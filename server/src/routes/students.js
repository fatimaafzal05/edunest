import { Router } from 'express';
import { Student, Family, Class, Inquiry, Challan, Payment } from '../models/index.js';
import { requirePerm, sectionFilter } from '../middleware/auth.js';
import { asyncH, audit, randomToken, toCSV } from '../utils/helpers.js';
import { nextNo, familyOutstanding } from '../services/fees.js';
import { crud } from './crud.js';

const r = Router();
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------- Students ----------
r.get('/students', requirePerm('students.view'), asyncH(async (req, res) => {
  const q = { schoolId: req.schoolId, status: req.query.status || 'active' };
  if (req.query.status === 'all') delete q.status;
  for (const k of ['classId', 'section', 'familyId', 'gender']) if (req.query[k]) q[k] = req.query[k];
  if (req.query.q) {
    const re = new RegExp(esc(req.query.q), 'i');
    q.$or = [{ name: re }, { admissionNo: re }, { rollNo: re }];
  }
  const sf = sectionFilter(req.user);
  const filter = sf ? { $and: [q, sf] } : q;
  const rows = await Student.find(filter).populate('classId', 'name').populate('familyId', 'guardianName phone cnic balance').sort({ name: 1 }).limit(2000).lean();
  if (req.query.format === 'csv') {
    res.type('text/csv').attachment('students.csv');
    return res.send(toCSV(rows.map((s) => ({ admissionNo: s.admissionNo, name: s.name, class: s.classId?.name, section: s.section, rollNo: s.rollNo, guardian: s.familyId?.guardianName, phone: s.familyId?.phone, status: s.status }))));
  }
  res.json(rows);
}));

r.get('/students/:id', requirePerm('students.view'), asyncH(async (req, res) => {
  const s = await Student.findOne({ _id: req.params.id, schoolId: req.schoolId }).populate('classId').populate('familyId').lean();
  if (!s) return res.status(404).json({ error: 'Not found' });
  const siblings = await Student.find({ familyId: s.familyId?._id, _id: { $ne: s._id } }).populate('classId', 'name').lean();
  res.json({ ...s, siblings });
}));

r.post('/students', requirePerm('students.create'), asyncH(async (req, res) => {
  const body = { ...req.body };
  // Create the family inline when a new guardian is given.
  if (!body.familyId && body.family) {
    const digits = (body.family.cnic || '').replace(/\D/g, '');
    let fam = digits ? await Family.findOne({ schoolId: req.schoolId, cnic: digits }) : null;
    if (!fam) fam = await Family.create({ ...body.family, cnic: digits || undefined, schoolId: req.schoolId, familyNo: await nextNo(req.schoolId, 'family', 'F') });
    body.familyId = fam._id;
  }
  delete body.family;
  const s = await Student.create({
    ...body, schoolId: req.schoolId,
    admissionNo: body.admissionNo || await nextNo(req.schoolId, 'admission', 'ADM'),
    qrToken: randomToken(8),
  });
  if (body.inquiryId) await Inquiry.updateOne({ _id: body.inquiryId, schoolId: req.schoolId }, { status: 'admitted', studentId: s._id });
  await audit(req, 'create', 'students', s._id, { name: s.name });
  res.status(201).json(s);
}));

r.put('/students/:id', requirePerm('students.edit'), asyncH(async (req, res) => {
  const before = await Student.findOne({ _id: req.params.id, schoolId: req.schoolId }).lean();
  if (!before) return res.status(404).json({ error: 'Not found' });
  const body = { ...req.body };
  delete body.schoolId; delete body._id; delete body.qrToken;
  const discountChanged = ['discountPercent', 'discountAmount'].some((k) => k in body && Number(body[k]) !== Number(before[k] || 0));
  if (discountChanged && !req.user.permissions.includes('*') && !req.user.permissions.includes('families.discount')) {
    return res.status(403).json({ error: 'You cannot change discounts' });
  }
  const s = await Student.findByIdAndUpdate(req.params.id, body, { new: true, runValidators: true });
  await audit(req, discountChanged ? 'discount_change' : 'update', 'students', s._id, {
    name: s.name, ...(discountChanged ? { from: [before.discountPercent, before.discountAmount], to: [s.discountPercent, s.discountAmount] } : {}),
  });
  res.json(s);
}));

// Withdraw / leaving certificate
r.post('/students/:id/withdraw', requirePerm('students.edit'), asyncH(async (req, res) => {
  const s = await Student.findOneAndUpdate(
    { _id: req.params.id, schoolId: req.schoolId },
    { status: req.body.status || 'withdrawn', leftOn: req.body.leftOn || new Date(), leavingReason: req.body.reason, conduct: req.body.conduct || 'Good' },
    { new: true },
  ).populate('classId', 'name').populate('familyId', 'guardianName');
  await audit(req, 'withdraw', 'students', s._id, { name: s.name, reason: req.body.reason });
  res.json(s);
}));

// Bulk promotion: move a class (optionally section) into the next class, or graduate to alumni.
r.post('/students/promote', requirePerm('students.promote'), asyncH(async (req, res) => {
  const { fromClassId, toClassId, section, toSection, sessionId, studentIds, graduate } = req.body;
  const f = { schoolId: req.schoolId, classId: fromClassId, status: 'active' };
  if (section) f.section = section;
  if (studentIds?.length) f._id = { $in: studentIds };
  const update = graduate ? { status: 'alumni', leftOn: new Date() } : { classId: toClassId, ...(toSection ? { section: toSection } : {}), ...(sessionId ? { sessionId } : {}) };
  const out = await Student.updateMany(f, update);
  await audit(req, 'promote', 'students', null, { fromClassId, toClassId, graduate: !!graduate, count: out.modifiedCount });
  res.json({ promoted: out.modifiedCount });
}));

// Bulk import from parsed spreadsheet rows: [{ name, className, section, guardianName, cnic, phone, monthlyFee, gender }]
r.post('/students/import', requirePerm('students.create'), asyncH(async (req, res) => {
  const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
  const classes = await Class.find({ schoolId: req.schoolId }).lean();
  const byName = new Map(classes.map((c) => [c.name.toLowerCase().trim(), c]));
  let created = 0; const errors = [];
  for (const [i, row] of rows.entries()) {
    try {
      if (!row.name || !row.guardianName) throw new Error('name and guardianName are required');
      let cls = byName.get(String(row.className || '').toLowerCase().trim());
      if (!cls && row.className) {
        cls = (await Class.create({ schoolId: req.schoolId, name: row.className, sections: row.section ? [{ name: row.section }] : [] })).toObject();
        byName.set(cls.name.toLowerCase(), cls);
      }
      const cnic = String(row.cnic || '').replace(/\D/g, '');
      let fam = cnic ? await Family.findOne({ schoolId: req.schoolId, cnic }) : await Family.findOne({ schoolId: req.schoolId, guardianName: row.guardianName, phone: row.phone });
      if (!fam) fam = await Family.create({ schoolId: req.schoolId, guardianName: row.guardianName, cnic: cnic || undefined, phone: row.phone, whatsapp: row.phone, address: row.address, familyNo: await nextNo(req.schoolId, 'family', 'F') });
      await Student.create({
        schoolId: req.schoolId, name: row.name, familyId: fam._id, classId: cls?._id, section: row.section, gender: row.gender,
        rollNo: row.rollNo, monthlyFee: row.monthlyFee ? Number(row.monthlyFee) : undefined,
        admissionNo: row.admissionNo || await nextNo(req.schoolId, 'admission', 'ADM'), qrToken: randomToken(8),
      });
      created += 1;
    } catch (e) {
      errors.push({ row: i + 1, error: e.message });
    }
  }
  await audit(req, 'import', 'students', null, { created, errors: errors.length });
  res.json({ created, errors });
}));

// QR ID card lookup (attendance scanner / gate)
r.get('/students/qr/:token', requirePerm('attendance.mark', 'students.view'), asyncH(async (req, res) => {
  const s = await Student.findOne({ schoolId: req.schoolId, qrToken: req.params.token }).populate('classId', 'name').lean();
  if (!s) return res.status(404).json({ error: 'Unknown card' });
  res.json(s);
}));

// ---------- Families ----------
r.get('/families', requirePerm('families.view'), asyncH(async (req, res) => {
  const q = { schoolId: req.schoolId };
  if (req.query.q) {
    const re = new RegExp(esc(req.query.q), 'i');
    q.$or = [{ guardianName: re }, { cnic: re }, { phone: re }, { familyNo: re }];
  }
  if (req.query.owing === '1') q.balance = { $gt: 0 };
  const fams = await Family.find(q).sort({ guardianName: 1 }).limit(1000).lean();
  const kids = await Student.find({ familyId: { $in: fams.map((f) => f._id) }, status: 'active' }).populate('classId', 'name').select('name classId section familyId').lean();
  res.json(fams.map((f) => ({ ...f, children: kids.filter((k) => String(k.familyId) === String(f._id)) })));
}));

r.get('/families/:id', requirePerm('families.view'), asyncH(async (req, res) => {
  const f = await Family.findOne({ _id: req.params.id, schoolId: req.schoolId }).lean();
  if (!f) return res.status(404).json({ error: 'Not found' });
  const [children, challans, payments, outstanding] = await Promise.all([
    Student.find({ familyId: f._id }).populate('classId', 'name').lean(),
    Challan.find({ familyId: f._id, schoolId: req.schoolId }).sort({ month: -1 }).limit(24).lean(),
    Payment.find({ familyId: f._id, schoolId: req.schoolId }).sort({ date: -1 }).limit(50).lean(),
    familyOutstanding(req.schoolId, f._id),
  ]);
  res.json({ ...f, children, challans, payments, outstanding: outstanding.total });
}));

r.use('/families', crud(Family, {
  module: 'families', sort: { guardianName: 1 },
  beforeCreate: async (data, req) => ({ ...data, cnic: (data.cnic || '').replace(/\D/g, '') || undefined, familyNo: await nextNo(req.schoolId, 'family', 'F') }),
}));

// ---------- Admission inquiries ----------
r.use('/inquiries', crud(Inquiry, { module: 'admissions', search: ['studentName', 'guardianName', 'phone'], filters: ['status'] }));

export default r;
