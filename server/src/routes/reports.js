import { Router } from 'express';
import mongoose from 'mongoose';
import { Student, Payment, Challan, Expense, Payslip, Inquiry, AuditLog, Staff, Mark, Exam, Class } from '../models/index.js';
import { requirePerm } from '../middleware/auth.js';
import { asyncH, today, thisMonth, toCSV, auditHash } from '../utils/helpers.js';
import { runTool } from '../services/ai/tools.js';
import { defaulters } from '../services/fees.js';

const r = Router();
const oid = (v) => new mongoose.Types.ObjectId(String(v));

// Owner dashboard: one call for all tiles + 12-month trend.
r.get('/dashboard', requirePerm('reports.view'), asyncH(async (req, res) => {
  const ctx = { schoolId: req.schoolId, role: 'owner' };
  const overview = await runTool(ctx, 'school_overview', {});
  const since = new Date(); since.setUTCMonth(since.getUTCMonth() - 11); since.setUTCDate(1);
  const [collected, spent, billed] = await Promise.all([
    Payment.aggregate([{ $match: { schoolId: oid(req.schoolId), status: 'confirmed', date: { $gte: since } } }, { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$date' } }, t: { $sum: '$amount' } } }]),
    Expense.aggregate([{ $match: { schoolId: oid(req.schoolId), date: { $gte: since } } }, { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$date' } }, t: { $sum: '$amount' } } }]),
    Challan.aggregate([{ $match: { schoolId: oid(req.schoolId), status: { $ne: 'void' }, month: { $gte: since.toISOString().slice(0, 7) } } }, { $group: { _id: '$month', t: { $sum: '$total' } } }]),
  ]);
  const months = [];
  for (let i = 0; i < 12; i += 1) { const d = new Date(since); d.setUTCMonth(since.getUTCMonth() + i); months.push(d.toISOString().slice(0, 7)); }
  const get = (arr, m) => arr.find((x) => x._id === m)?.t || 0;
  const trend = months.map((m) => ({ month: m, billed: get(billed, m), collected: get(collected, m), expenses: get(spent, m) }));
  const salary = await Payslip.aggregate([{ $match: { schoolId: oid(req.schoolId), month: thisMonth() } }, { $group: { _id: null, net: { $sum: '$net' } } }]);
  const d = await defaulters(req.schoolId);
  const expensesMonth = get(spent, thisMonth());
  res.json({
    ...overview, trend,
    salaries_this_month: salary[0]?.net || 0, expenses_this_month: expensesMonth,
    defaulter_families: d.length, top_defaulters: d.slice(0, 5).map((x) => ({ guardian: x.family?.guardianName, due: x.due, months: x.months.length, risk: x.risk })),
    new_inquiries: await Inquiry.countDocuments({ schoolId: req.schoolId, status: 'new' }),
    pending_proofs: await Payment.countDocuments({ schoolId: req.schoolId, status: 'pending_review' }),
  });
}));

// Named reports. Each returns rows; ?format=csv downloads them.
const REPORTS = {
  'daily-collection': async (s, q) => {
    const d = q.date || today();
    const rows = await Payment.find({ schoolId: s, status: 'confirmed', date: { $gte: new Date(`${d}T00:00:00Z`), $lt: new Date(new Date(`${d}T00:00:00Z`).getTime() + 86400000) } }).populate('familyId', 'guardianName').populate('receivedBy', 'name').lean();
    return rows.map((p) => ({ receipt: p.receiptNo, family: p.familyId?.guardianName, amount: p.amount, method: p.method, by: p.receivedBy?.name || 'Online' }));
  },
  defaulters: async (s) => (await defaulters(s)).map((d) => ({ guardian: d.family?.guardianName, phone: d.family?.phone, children: d.children.map((c) => c.name).join(', '), due: d.due, months: d.months.join(' '), days_overdue: d.daysOverdue, risk: d.risk })),
  'monthly-fee': async (s, q) => {
    const rows = await Challan.find({ schoolId: s, month: q.month || thisMonth(), status: { $ne: 'void' } }).populate('familyId', 'guardianName').lean();
    return rows.map((c) => ({ challan: c.challanNo, family: c.familyId?.guardianName, total: c.total, paid: c.paid, balance: c.total - c.paid, status: c.status }));
  },
  'class-strength': async (s) => runTool({ schoolId: s, role: 'owner' }, 'class_strength', {}),
  admissions: async (s, q) => {
    const from = new Date(q.from || `${thisMonth()}-01`); const to = new Date(new Date(q.to || today()).getTime() + 86400000);
    const rows = await Student.find({ schoolId: s, admissionDate: { $gte: from, $lt: to } }).populate('classId', 'name').populate('familyId', 'guardianName phone').lean();
    return rows.map((x) => ({ admissionNo: x.admissionNo, name: x.name, class: x.classId?.name, section: x.section, guardian: x.familyId?.guardianName, phone: x.familyId?.phone, date: x.admissionDate?.toISOString().slice(0, 10) }));
  },
  withdrawals: async (s) => (await Student.find({ schoolId: s, status: { $in: ['withdrawn', 'alumni'] } }).populate('classId', 'name').lean()).map((x) => ({ name: x.name, class: x.classId?.name, status: x.status, left: x.leftOn?.toISOString().slice(0, 10), reason: x.leavingReason })),
  inquiries: async (s) => (await Inquiry.find({ schoolId: s }).sort({ createdAt: -1 }).lean()).map((x) => ({ student: x.studentName, guardian: x.guardianName, phone: x.phone, class: x.classApplied, status: x.status, date: x.createdAt.toISOString().slice(0, 10) })),
  payroll: async (s, q) => (await Payslip.find({ schoolId: s, month: q.month || thisMonth() }).populate('staffId', 'name designation').lean()).map((p) => ({ staff: p.staffId?.name, designation: p.staffId?.designation, basic: p.basic, allowances: p.allowances, deductions: p.absentDeduction + p.loanDeduction + p.otherDeduction, net: p.net, status: p.status })),
  staff: async (s) => (await Staff.find({ schoolId: s }).lean()).map((x) => ({ employeeNo: x.employeeNo, name: x.name, designation: x.designation, department: x.department, phone: x.phone, cnic: x.cnic, salary: x.basicSalary, status: x.status })),
  expenses: async (s, q) => {
    const from = new Date(q.from || `${thisMonth()}-01`); const to = new Date(new Date(q.to || today()).getTime() + 86400000);
    return (await Expense.find({ schoolId: s, date: { $gte: from, $lt: to } }).sort({ date: 1 }).lean()).map((e) => ({ date: e.date.toISOString().slice(0, 10), category: e.category, description: e.description, vendor: e.vendor, amount: e.amount, paidFrom: e.paidFrom }));
  },
  // Subject x class average heatmap for an exam
  'exam-heatmap': async (s, q) => {
    const exam = q.examId ? await Exam.findOne({ _id: q.examId, schoolId: s }).lean() : await Exam.findOne({ schoolId: s, startDate: { $lte: new Date() } }).sort({ startDate: -1 }).lean();
    if (!exam) return [];
    const rows = await Mark.aggregate([{ $match: { examId: exam._id } }, { $group: { _id: { c: '$classId', s: '$subject' }, obt: { $sum: '$obtained' }, max: { $sum: '$maxMarks' } } }]);
    const cls = new Map((await Class.find({ schoolId: s }).lean()).map((c) => [String(c._id), c.name]));
    return rows.map((x) => ({ exam: exam.name, class: cls.get(String(x._id.c)), subject: x._id.s, average_percent: x.max ? Math.round((x.obt / x.max) * 100) : 0 }));
  },
};

r.get('/reports', requirePerm('reports.view'), (req, res) => res.json(Object.keys(REPORTS)));

r.get('/reports/:name', requirePerm('reports.view'), asyncH(async (req, res) => {
  const fn = REPORTS[req.params.name];
  if (!fn) return res.status(404).json({ error: 'Unknown report' });
  const rows = await fn(req.schoolId, req.query);
  if (req.query.format === 'csv') {
    if (!req.user.permissions.includes('*') && !req.user.permissions.includes('reports.export')) return res.status(403).json({ error: 'Export not allowed' });
    res.type('text/csv').attachment(`${req.params.name}.csv`);
    return res.send(toCSV(rows));
  }
  res.json(rows);
}));

// ---------- Audit log ----------
r.get('/audit', requirePerm('audit.view'), asyncH(async (req, res) => {
  const q = { schoolId: req.schoolId };
  if (req.query.module) q.module = req.query.module;
  if (req.query.userId) q.userId = req.query.userId;
  res.json(await AuditLog.find(q).sort({ _id: -1 }).limit(Number(req.query.limit) || 300).lean());
}));

// Recomputes the hash chain to show the log hasn't been edited.
r.get('/audit/verify', requirePerm('audit.view'), asyncH(async (req, res) => {
  const logs = await AuditLog.find({ schoolId: req.schoolId }).sort({ _id: 1 }).lean();
  let prev = 'genesis'; let broken = null;
  for (const l of logs) {
    const expected = auditHash({ action: l.action, module: l.module, entityId: l.entityId, details: l.details, user: String(l.userId), prevHash: l.prevHash, t: l.ts });
    if (l.prevHash !== prev || expected !== l.hash) { broken = l._id; break; }
    prev = l.hash;
  }
  res.json({ entries: logs.length, intact: !broken, brokenAt: broken });
}));

export default r;
