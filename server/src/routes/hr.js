import { Router } from 'express';
import { Staff, Payslip, Loan, StaffAttendance, School } from '../models/index.js';
import { requirePerm } from '../middleware/auth.js';
import { asyncH, audit, thisMonth, HttpError, randomToken } from '../utils/helpers.js';
import { postSalaryPaid, post } from '../services/ledger.js';
import { nextNo } from '../services/fees.js';
import { crud } from './crud.js';

const r = Router();

r.use('/staff', crud(Staff, {
  module: 'staff', sort: { name: 1 }, search: ['name', 'designation', 'phone', 'cnic'], filters: ['department', 'status'],
  beforeCreate: async (d, req) => ({ ...d, employeeNo: d.employeeNo || await nextNo(req.schoolId, 'employee', 'EMP'), qrToken: randomToken(8) }),
}));

r.get('/loans', requirePerm('payroll.view'), asyncH(async (req, res) => {
  res.json(await Loan.find({ schoolId: req.schoolId }).populate('staffId', 'name').sort({ issuedOn: -1 }).lean());
}));

r.post('/loans', requirePerm('payroll.loans'), asyncH(async (req, res) => {
  const { staffId, amount, monthlyDeduction, reason, paidFrom = 'cash' } = req.body;
  const loan = await Loan.create({ schoolId: req.schoolId, staffId, amount, monthlyDeduction, remaining: amount, reason });
  await post(req.schoolId, { memo: `Staff loan: ${reason || ''}`, source: 'payroll', userId: req.user._id, lines: [{ code: '1200', debit: Number(amount) }, { code: paidFrom === 'bank' ? '1010' : '1000', credit: Number(amount) }] });
  await audit(req, 'loan', 'payroll', loan._id, { staffId, amount });
  res.status(201).json(loan);
}));

// Generate payslips for a month: basic + allowances - absent days - loan instalments.
r.post('/payroll/generate', requirePerm('payroll.generate'), asyncH(async (req, res) => {
  const month = req.body.month || thisMonth();
  const school = await School.findById(req.schoolId).lean();
  const staff = await Staff.find({ schoolId: req.schoolId, status: 'active' }).lean();
  const att = await StaffAttendance.find({ schoolId: req.schoolId, date: { $regex: `^${month}` } }).lean();
  const workingDays = Number(req.body.workingDays) || 26;
  const freeAbsences = Number(req.body.paidLeaves ?? 1);
  let created = 0;
  for (const s of staff) {
    if (await Payslip.exists({ staffId: s._id, month })) continue;
    const absentDays = att.reduce((n, d) => n + (d.records.find((x) => String(x.staffId) === String(s._id))?.status === 'A' ? 1 : 0), 0);
    const chargeable = Math.max(0, absentDays - freeAbsences);
    const absentDeduction = Math.round((s.basicSalary / workingDays) * chargeable);
    const loans = await Loan.find({ schoolId: req.schoolId, staffId: s._id, remaining: { $gt: 0 } }).lean();
    const loanDeduction = loans.reduce((a, l) => a + Math.min(l.monthlyDeduction || 0, l.remaining), 0);
    const gross = (s.basicSalary || 0) + (s.allowances || 0);
    await Payslip.create({
      schoolId: req.schoolId, campusId: s.campusId, staffId: s._id, month, basic: s.basicSalary, allowances: s.allowances,
      absentDays, absentDeduction, loanDeduction, net: Math.max(0, gross - absentDeduction - loanDeduction),
    });
    created += 1;
  }
  await audit(req, 'generate', 'payroll', null, { month, created, currency: school.currency });
  res.json({ month, created });
}));

r.get('/payroll', requirePerm('payroll.view'), asyncH(async (req, res) => {
  const rows = await Payslip.find({ schoolId: req.schoolId, month: req.query.month || thisMonth() }).populate('staffId', 'name designation employeeNo bankAccount cnic').sort({ createdAt: 1 }).lean();
  res.json(rows);
}));

r.put('/payroll/:id', requirePerm('payroll.generate'), asyncH(async (req, res) => {
  const p = await Payslip.findOne({ _id: req.params.id, schoolId: req.schoolId });
  if (!p || p.status === 'paid') throw new HttpError(400, 'Payslip not editable');
  for (const k of ['bonus', 'otherDeduction', 'absentDeduction', 'loanDeduction']) if (req.body[k] !== undefined) p[k] = Number(req.body[k]);
  p.net = Math.max(0, p.basic + p.allowances + p.bonus - p.absentDeduction - p.loanDeduction - p.otherDeduction);
  await p.save();
  await audit(req, 'update', 'payroll', p._id, req.body);
  res.json(p);
}));

r.post('/payroll/:id/pay', requirePerm('payroll.pay'), asyncH(async (req, res) => {
  const p = await Payslip.findOne({ _id: req.params.id, schoolId: req.schoolId });
  if (!p || p.status === 'paid') throw new HttpError(400, 'Already paid or missing');
  const method = req.body.method || 'cash';
  p.status = 'paid'; p.paidOn = new Date(); p.method = method;
  await p.save();
  // Reduce loans by the instalment taken
  let left = p.loanDeduction;
  for (const l of await Loan.find({ schoolId: req.schoolId, staffId: p.staffId, remaining: { $gt: 0 } }).sort({ issuedOn: 1 })) {
    if (left <= 0) break;
    const take = Math.min(left, l.remaining);
    l.remaining -= take; left -= take;
    await l.save();
  }
  await postSalaryPaid(req.schoolId, p, method, req.user._id);
  await audit(req, 'salary_paid', 'payroll', p._id, { net: p.net, month: p.month });
  res.json(p);
}));

r.get('/payroll/:id/slip', requirePerm('payroll.view'), asyncH(async (req, res) => {
  const p = await Payslip.findOne({ _id: req.params.id, schoolId: req.schoolId }).populate('staffId').lean();
  const school = await School.findById(req.schoolId).lean();
  res.json({ ...p, school: { name: school.name, address: school.address } });
}));

export default r;
