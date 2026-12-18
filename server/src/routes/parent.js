// Parent portal: everything is scoped to req.user.familyId. A parent can never pass another family's id.
import { Router } from 'express';
import { Student, Family, Attendance, Diary, Announcement, Exam, Thread, Payment, School, Class, User } from '../models/index.js';
import { requireRole } from '../middleware/auth.js';
import { asyncH, HttpError, today } from '../utils/helpers.js';
import { familyOutstanding, collectPayment } from '../services/fees.js';
import { examResults } from './academics.js';
import { classifyMessage } from '../services/ai/features.js';
import { aiEnabled } from '../services/ai/assistant.js';

const r = Router();
r.use(requireRole('parent'));

async function myChild(req, id) {
  const s = await Student.findOne({ _id: id, schoolId: req.schoolId, familyId: req.user.familyId }).populate('classId', 'name').lean();
  if (!s) throw new HttpError(404, 'Not found');
  return s;
}

r.get('/home', asyncH(async (req, res) => {
  const [family, children, school, fees] = await Promise.all([
    Family.findById(req.user.familyId).lean(),
    Student.find({ familyId: req.user.familyId, schoolId: req.schoolId, status: 'active' }).populate('classId', 'name').lean(),
    School.findById(req.schoolId).lean(),
    familyOutstanding(req.schoolId, req.user.familyId),
  ]);
  const d = today();
  const att = await Attendance.find({ schoolId: req.schoolId, date: d, 'records.studentId': { $in: children.map((c) => c._id) } }).lean();
  const todayStatus = Object.fromEntries(children.map((c) => {
    const rec = att.flatMap((a) => a.records).find((x) => String(x.studentId) === String(c._id));
    return [String(c._id), rec?.status || null];
  }));
  res.json({ family, children, todayStatus, school: { name: school.name, phone: school.phone, parentAI: school.settings.parentAI }, fees: { total: fees.total, challans: fees.challans } });
}));

r.get('/children/:id/attendance', asyncH(async (req, res) => {
  const s = await myChild(req, req.params.id);
  const month = req.query.month || today().slice(0, 7);
  const rows = await Attendance.find({ schoolId: req.schoolId, date: { $regex: `^${month}` }, 'records.studentId': s._id }).sort({ date: 1 }).lean();
  res.json(rows.map((a) => ({ date: a.date, status: a.records.find((x) => String(x.studentId) === String(s._id))?.status })));
}));

r.get('/children/:id/results', asyncH(async (req, res) => {
  const s = await myChild(req, req.params.id);
  const exams = await Exam.find({ schoolId: req.schoolId, published: true, 'classes.classId': s.classId._id }).sort({ startDate: -1 }).lean();
  const out = [];
  for (const e of exams) {
    const rs = await examResults(req.schoolId, e._id, s.classId._id, s.section);
    const row = rs.rows.find((x) => String(x.studentId) === String(s._id));
    if (row) out.push({ exam: e.name, examId: e._id, class: rs.class, school: rs.school, classSize: rs.rows.length, ...row });
  }
  res.json(out);
}));

r.get('/diary', asyncH(async (req, res) => {
  const kids = await Student.find({ familyId: req.user.familyId, status: 'active' }).lean();
  if (!kids.length) return res.json([]);
  const from = req.query.from || new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const rows = await Diary.find({
    schoolId: req.schoolId, date: { $gte: from },
    $or: kids.map((k) => ({ classId: k.classId, $or: [{ section: k.section }, { section: '' }, { section: null }] })),
  }).populate('classId', 'name').sort({ date: -1 }).lean();
  res.json(rows.map((d) => ({ ...d, seen: d.seenBy?.some((x) => String(x.familyId) === String(req.user.familyId)), seenBy: undefined })));
}));

r.post('/diary/:id/seen', asyncH(async (req, res) => {
  await Diary.updateOne(
    { _id: req.params.id, schoolId: req.schoolId, 'seenBy.familyId': { $ne: req.user.familyId } },
    { $push: { seenBy: { familyId: req.user.familyId, at: new Date() } } },
  );
  res.json({ ok: true });
}));

r.get('/announcements', asyncH(async (req, res) => {
  const classIds = await Student.distinct('classId', { familyId: req.user.familyId, status: 'active' });
  res.json(await Announcement.find({
    schoolId: req.schoolId,
    $or: [{ audience: { $in: ['all_parents', 'everyone'] } }, { audience: 'class', classIds: { $in: classIds } }],
  }).sort({ createdAt: -1 }).limit(50).lean());
}));

r.get('/fees', asyncH(async (req, res) => {
  const fees = await familyOutstanding(req.schoolId, req.user.familyId);
  const payments = await Payment.find({ schoolId: req.schoolId, familyId: req.user.familyId }).sort({ date: -1 }).limit(24).lean();
  res.json({ ...fees, payments });
}));

// Bank transfer / wallet payment: parent uploads the screenshot (as a URL or data URL); staff approve it.
r.post('/fees/proof', asyncH(async (req, res) => {
  const { amount, method = 'bank', reference, proofUrl } = req.body;
  if (proofUrl && proofUrl.length > 3_000_000) throw new HttpError(413, 'Screenshot too large');
  const out = await collectPayment(req.schoolId, { familyId: req.user.familyId, amount, method, reference, proofUrl, status: 'pending_review', sendReceipt: false });
  res.status(201).json({ ok: true, paymentId: out.payment._id });
}));

// Helpdesk: parents message the class teacher / office. Teacher numbers stay private.
r.get('/threads', asyncH(async (req, res) => {
  res.json(await Thread.find({ schoolId: req.schoolId, familyId: req.user.familyId }).populate('studentId', 'name').sort({ lastMessageAt: -1 }).lean());
}));

r.post('/threads', asyncH(async (req, res) => {
  const { studentId, subject, text } = req.body;
  const s = await myChild(req, studentId);
  const cls = await Class.findById(s.classId._id).lean();
  const teacherStaffId = cls?.sections?.find((x) => x.name === s.section)?.teacherId;
  const teacherUser = teacherStaffId ? await User.findOne({ schoolId: req.schoolId, staffId: teacherStaffId, active: true }).lean() : null;
  let triage;
  if (aiEnabled()) { try { triage = await classifyMessage(text); } catch { triage = null; } }
  const t = await Thread.create({
    schoolId: req.schoolId, familyId: req.user.familyId, studentId: s._id,
    subject: subject || (triage ? `${triage.intent}${triage.urgency === 'high' ? ' (urgent)' : ''}` : 'Message'),
    assignedTo: teacherUser?._id,
    messages: [{ from: 'parent', userId: req.user._id, name: req.user.name, text }], lastMessageAt: new Date(),
  });
  res.status(201).json(t);
}));

r.post('/threads/:id/reply', asyncH(async (req, res) => {
  const t = await Thread.findOne({ _id: req.params.id, schoolId: req.schoolId, familyId: req.user.familyId });
  if (!t) throw new HttpError(404, 'Not found');
  t.messages.push({ from: 'parent', userId: req.user._id, name: req.user.name, text: req.body.text });
  t.status = 'open'; t.lastMessageAt = new Date();
  await t.save();
  res.json(t);
}));

export default r;
