import { Router } from 'express';
import { Challan, Payment, Family, Fund, School, Journal } from '../models/index.js';
import { requirePerm } from '../middleware/auth.js';
import { asyncH, audit, toCSV, money, thisMonth, HttpError } from '../utils/helpers.js';
import { generateChallans, collectPayment, applyPayment, defaulters, applyLateFees, familyOutstanding } from '../services/fees.js';
import { post } from '../services/ledger.js';
import { notify } from '../services/whatsapp.js';
import { draftFeeReminder } from '../services/ai/features.js';
import { aiEnabled } from '../services/ai/assistant.js';
import { crud } from './crud.js';

const r = Router();

r.use('/funds', crud(Fund, { module: 'funds', sort: { name: 1 } }));

r.get('/challans', requirePerm('fees.view'), asyncH(async (req, res) => {
  const q = { schoolId: req.schoolId };
  for (const k of ['month', 'status', 'familyId']) if (req.query[k]) q[k] = req.query[k];
  if (!req.query.status) q.status = { $ne: 'void' };
  const rows = await Challan.find(q).populate('familyId', 'guardianName phone familyNo address').sort({ month: -1, challanNo: 1 }).limit(3000).lean();
  res.json(rows);
}));

r.get('/challans/:id', requirePerm('fees.view'), asyncH(async (req, res) => {
  const c = await Challan.findOne({ _id: req.params.id, schoolId: req.schoolId }).populate('familyId').lean();
  if (!c) throw new HttpError(404, 'Not found');
  const school = await School.findById(req.schoolId).lean();
  res.json({ ...c, school: { name: school.name, address: school.address, phone: school.phone } });
}));

r.post('/challans/generate', requirePerm('fees.generate'), asyncH(async (req, res) => {
  const out = await generateChallans(req.schoolId, { ...req.body, month: req.body.month || thisMonth(), userId: req.user._id });
  await audit(req, 'generate', 'fees', null, { month: req.body.month, ...out });
  res.json(out);
}));

r.post('/challans/:id/void', requirePerm('fees.void'), asyncH(async (req, res) => {
  const c = await Challan.findOne({ _id: req.params.id, schoolId: req.schoolId });
  if (!c) throw new HttpError(404, 'Not found');
  if (c.paid > 0) throw new HttpError(400, 'Cannot void a challan that has payments');
  c.status = 'void';
  await c.save();
  // Reverse every journal raised for this challan (the challan itself and any late fee)
  const originals = await Journal.find({ schoolId: req.schoolId, ref: c.challanNo, source: 'fee' }).lean();
  for (const j of originals) {
    await post(req.schoolId, { memo: `Void: ${j.memo}`, ref: c.challanNo, source: 'fee_void', userId: req.user._id, lines: j.lines.map((l) => ({ accountId: l.accountId, debit: l.credit, credit: l.debit })) });
  }
  await Family.updateOne({ _id: c.familyId }, { balance: (await familyOutstanding(req.schoolId, c.familyId)).total });
  await audit(req, 'void', 'fees', c._id, { challanNo: c.challanNo, total: c.total, reason: req.body.reason });
  res.json({ ok: true });
}));

// Counter cash: pay against a family in one step.
r.post('/collect', requirePerm('fees.collect'), asyncH(async (req, res) => {
  const out = await collectPayment(req.schoolId, { ...req.body, userId: req.user._id });
  await audit(req, 'fee_collect', 'fees', out.payment._id, { familyId: req.body.familyId, amount: req.body.amount, method: req.body.method, receipt: out.payment.receiptNo });
  res.json(out);
}));

r.get('/payments', requirePerm('fees.view'), asyncH(async (req, res) => {
  const q = { schoolId: req.schoolId };
  if (req.query.status) q.status = req.query.status;
  if (req.query.from || req.query.to) q.date = { ...(req.query.from ? { $gte: new Date(req.query.from) } : {}), ...(req.query.to ? { $lt: new Date(new Date(req.query.to).getTime() + 86400000) } : {}) };
  const rows = await Payment.find(q).populate('familyId', 'guardianName familyNo').populate('receivedBy', 'name').sort({ date: -1 }).limit(2000).lean();
  if (req.query.format === 'csv') {
    res.type('text/csv').attachment('payments.csv');
    return res.send(toCSV(rows.map((p) => ({ date: p.date.toISOString().slice(0, 10), receipt: p.receiptNo, family: p.familyId?.guardianName, amount: p.amount, method: p.method, reference: p.reference, by: p.receivedBy?.name }))));
  }
  res.json(rows);
}));

r.get('/payments/:id/receipt', requirePerm('fees.view'), asyncH(async (req, res) => {
  const p = await Payment.findOne({ _id: req.params.id, schoolId: req.schoolId }).populate('familyId').populate('receivedBy', 'name').lean();
  if (!p) throw new HttpError(404, 'Not found');
  const school = await School.findById(req.schoolId).lean();
  res.json({ ...p, school: { name: school.name, address: school.address, phone: school.phone } });
}));

// Bank-transfer screenshots uploaded by parents: approve or reject.
r.post('/payments/:id/review', requirePerm('fees.collect'), asyncH(async (req, res) => {
  const p = await Payment.findOne({ _id: req.params.id, schoolId: req.schoolId, status: 'pending_review' });
  if (!p) throw new HttpError(404, 'Not pending');
  if (req.body.approve) {
    p.status = 'confirmed'; p.receivedBy = req.user._id;
    const fam = await Family.findById(p.familyId);
    const out = await applyPayment(req.schoolId, p, fam, req.user._id);
    await audit(req, 'proof_approve', 'fees', p._id, { amount: p.amount });
    return res.json(out);
  }
  p.status = 'rejected';
  await p.save();
  await audit(req, 'proof_reject', 'fees', p._id, { amount: p.amount, reason: req.body.reason });
  res.json({ ok: true });
}));

r.get('/defaulters', requirePerm('fees.view'), asyncH(async (req, res) => {
  const rows = await defaulters(req.schoolId, { minAmount: Number(req.query.min) || 1, classId: req.query.classId });
  if (req.query.format === 'csv') {
    res.type('text/csv').attachment('defaulters.csv');
    return res.send(toCSV(rows.map((d) => ({ guardian: d.family?.guardianName, phone: d.family?.phone, children: d.children.map((c) => `${c.name} (${c.class})`).join('; '), due: d.due, months: d.months.join(' '), daysOverdue: d.daysOverdue, risk: d.risk }))));
  }
  res.json(rows);
}));

// Send reminders to selected defaulters. With ai=true each message is personalised by Gemini.
r.post('/reminders', requirePerm('fees.collect'), asyncH(async (req, res) => {
  const { familyIds, ai = false, lang = 'roman_urdu', template } = req.body;
  const school = await School.findById(req.schoolId).lean();
  let rows = await defaulters(req.schoolId);
  if (familyIds?.length) rows = rows.filter((d) => familyIds.includes(String(d.familyId)));
  let sent = 0;
  for (const d of rows) {
    const to = d.family?.whatsapp || d.family?.phone;
    if (!to) continue;
    let body;
    if (ai && aiEnabled()) {
      try { body = await draftFeeReminder(req.schoolId, d, lang); } catch { body = null; }
    }
    if (!body) {
      body = (template || 'Dear {guardian}, fee of {amount} for {months} is pending for {children}. Kindly pay at the earliest. - {school}')
        .replace('{guardian}', d.family.guardianName).replace('{amount}', money(d.due)).replace('{months}', d.months.join(', '))
        .replace('{children}', d.children.map((c) => c.name).join(', ')).replace('{school}', school.name);
    }
    await notify(req.schoolId, { to, body, kind: 'fee_reminder', meta: { familyId: d.familyId, due: d.due } });
    sent += 1;
  }
  await audit(req, 'reminders', 'fees', null, { sent, ai });
  res.json({ sent });
}));

r.post('/late-fees/apply', requirePerm('fees.edit'), asyncH(async (req, res) => {
  res.json({ applied: await applyLateFees(req.schoolId) });
}));

// Daily collection summary (cash counter close)
r.get('/daily', requirePerm('fees.view'), asyncH(async (req, res) => {
  const d = req.query.date || new Date().toISOString().slice(0, 10);
  const start = new Date(`${d}T00:00:00Z`);
  const end = new Date(start.getTime() + 86400000);
  const rows = await Payment.find({ schoolId: req.schoolId, status: 'confirmed', date: { $gte: start, $lt: end } }).populate('familyId', 'guardianName').populate('receivedBy', 'name').lean();
  const byMethod = {}; const byUser = {};
  rows.forEach((p) => {
    byMethod[p.method] = (byMethod[p.method] || 0) + p.amount;
    const u = p.receivedBy?.name || 'Online';
    byUser[u] = (byUser[u] || 0) + p.amount;
  });
  res.json({ date: d, total: rows.reduce((a, p) => a + p.amount, 0), count: rows.length, byMethod, byUser, payments: rows });
}));

export default r;
