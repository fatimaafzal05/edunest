// Read-only lookup tools the AI assistant can call. Nothing here writes to the database.
// Every tool runs inside a context { schoolId, role, familyId }: parents only ever see their own children.
import mongoose from 'mongoose';
import {
  Student, Family, Class, Attendance, Exam, Mark, Payment, Challan, Payslip, Staff, StaffAttendance,
  Expense, Inquiry, Task, Diary, Announcement, School,
} from '../../models/index.js';
import { defaulters, familyOutstanding } from '../fees.js';
import { profitAndLoss } from '../ledger.js';
import { today, thisMonth, gradeFor } from '../../utils/helpers.js';

const oid = (v) => new mongoose.Types.ObjectId(String(v));
const rx = (s) => new RegExp(String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
const dayStart = (d) => new Date(`${d}T00:00:00Z`);
const addDays = (d, n) => new Date(dayStart(d).getTime() + n * 86400000);
const isoDay = (dt) => dt.toISOString().slice(0, 10);

async function findClass(ctx, name) {
  if (!name) return null;
  return Class.findOne({ schoolId: ctx.schoolId, name: rx(name) }).lean();
}

// Students visible in this context, matched by name / admission no / roll no.
async function findStudents(ctx, query, limit = 5) {
  const f = { schoolId: ctx.schoolId };
  if (ctx.role === 'parent') f.familyId = ctx.familyId;
  if (query) f.$or = [{ name: rx(query) }, { admissionNo: String(query) }, { rollNo: String(query) }];
  return Student.find(f).populate('classId', 'name').limit(limit).lean();
}

async function attendancePercent(ctx, studentId, days = 30) {
  const from = isoDay(addDays(today(), -days));
  const rows = await Attendance.aggregate([
    { $match: { schoolId: oid(ctx.schoolId), date: { $gte: from } } },
    { $unwind: '$records' }, { $match: { 'records.studentId': oid(studentId) } },
    { $group: { _id: '$records.status', n: { $sum: 1 } } },
  ]);
  const c = Object.fromEntries(rows.map((r) => [r._id, r.n]));
  const total = rows.reduce((s, r) => s + r.n, 0);
  return { days_marked: total, present: c.P || 0, absent: c.A || 0, late: c.L || 0, leave: c.LV || 0, percent: total ? Math.round((((c.P || 0) + (c.L || 0)) / total) * 100) : null };
}

async function studentResults(ctx, student, examName) {
  const examF = { schoolId: ctx.schoolId };
  if (examName) examF.name = rx(examName);
  if (ctx.role === 'parent') examF.published = true;
  const exams = await Exam.find(examF).sort({ startDate: -1 }).limit(examName ? 3 : 2).lean();
  const school = await School.findById(ctx.schoolId).lean();
  const out = [];
  for (const e of exams) {
    const marks = await Mark.find({ examId: e._id, studentId: student._id }).lean();
    if (!marks.length) continue;
    const obt = marks.reduce((s, m) => s + (m.obtained || 0), 0);
    const max = marks.reduce((s, m) => s + (m.maxMarks || 0), 0);
    const pct = max ? Math.round((obt / max) * 1000) / 10 : 0;
    out.push({ exam: e.name, subjects: marks.map((m) => ({ subject: m.subject, obtained: m.absent ? 'absent' : m.obtained, max: m.maxMarks })), total: `${obt}/${max}`, percent: pct, grade: gradeFor(pct, school.settings.gradeBands) });
  }
  return out;
}

const T = (name, description, properties = {}, required = []) => ({
  name, description, input_schema: { type: 'object', properties, required, additionalProperties: false },
});
const str = (d) => ({ type: 'string', description: d });
const int = (d) => ({ type: 'integer', description: d });

export const OWNER_TOOLS = [
  T('school_overview', 'Headline numbers right now: active students, families, staff, classes, today attendance %, this month fee billed/collected, total outstanding.'),
  T('fee_collection', 'Fees collected between two dates, with totals by payment method and by day.', { from: str('YYYY-MM-DD, default first of this month'), to: str('YYYY-MM-DD inclusive, default today') }),
  T('list_defaulters', 'Families with overdue fees, largest first, with children, months unpaid and a risk score.', { limit: int('default 10'), class_name: str('optional class filter, e.g. "Class 5"'), min_amount: int('minimum due') }),
  T('find_family', 'Look up a family by guardian name, CNIC, phone or family number: balance, children, open challans.', { query: str('name / CNIC / phone') }, ['query']),
  T('family_ledger', 'Recent payments and challans for one family.', { query: str('guardian name / CNIC / phone') }, ['query']),
  T('find_student', 'Student profile: class, section, family, fee balance, attendance % over 30 days.', { query: str('student name, admission no or roll no') }, ['query']),
  T('student_attendance', 'Attendance record for one student over N days, with absent dates.', { query: str('student name or admission no'), days: int('default 30') }, ['query']),
  T('attendance_summary', 'Present / absent / late / leave counts per class for a date.', { date: str('YYYY-MM-DD, default today'), class_name: str('optional') }),
  T('absent_students', 'Names of absent students on a date.', { date: str('YYYY-MM-DD, default today'), class_name: str('optional') }),
  T('staff_attendance', 'Staff present/absent for a date.', { date: str('YYYY-MM-DD, default today') }),
  T('exam_results', 'Subject-wise marks, percent and grade for a student.', { query: str('student name or admission no'), exam_name: str('optional exam name') }, ['query']),
  T('class_toppers', 'Top students of a class in an exam.', { class_name: str('class name'), exam_name: str('optional, default latest'), limit: int('default 5') }, ['class_name']),
  T('upcoming_exams', 'Exams starting from today.'),
  T('class_strength', 'Active student count per class and section.'),
  T('fee_structure', 'Monthly and admission fee for each class.'),
  T('payroll_summary', 'Payroll totals for a month: gross, deductions, net, paid vs unpaid.', { month: str('YYYY-MM, default this month') }),
  T('expense_summary', 'Expenses by category between two dates.', { from: str('YYYY-MM-DD'), to: str('YYYY-MM-DD inclusive') }),
  T('profit_and_loss', 'Income, expenses and net profit between two dates from the double-entry ledger.', { from: str('YYYY-MM-DD'), to: str('YYYY-MM-DD inclusive') }),
  T('compare_months', 'Compare fee collection, expenses and new admissions between two months.', { month_a: str('YYYY-MM'), month_b: str('YYYY-MM') }, ['month_a', 'month_b']),
  T('admissions_summary', 'New admissions, withdrawals and admission inquiries between two dates.', { from: str('YYYY-MM-DD'), to: str('YYYY-MM-DD inclusive') }),
  T('open_tasks', 'Open admin to-do tasks with assignee and due date.'),
  T('diary', 'Homework / diary entries for a date.', { date: str('YYYY-MM-DD, default today'), class_name: str('optional') }),
  T('recent_announcements', 'Last 10 circulars / announcements.'),
  T('pending_payment_proofs', 'Parent-uploaded bank transfer screenshots waiting for approval.'),
];

const PARENT_TOOL_NAMES = ['my_children', 'student_attendance', 'exam_results', 'my_fees', 'diary', 'upcoming_exams', 'recent_announcements', 'fee_structure'];
export const PARENT_TOOLS = [
  T('my_children', 'The children in this family with class and section.'),
  T('my_fees', 'This family\'s open challans, total due and last payments.'),
  ...OWNER_TOOLS.filter((t) => PARENT_TOOL_NAMES.includes(t.name)),
];

function range(from, to) {
  const f = from || `${thisMonth()}-01`;
  const t = to || today();
  return { from: dayStart(f), to: addDays(t, 1), label: `${f} to ${t}` };
}

const handlers = {
  async school_overview(ctx) {
    const s = ctx.schoolId;
    const [students, families, staff, classes] = await Promise.all([
      Student.countDocuments({ schoolId: s, status: 'active' }), Family.countDocuments({ schoolId: s }),
      Staff.countDocuments({ schoolId: s, status: 'active' }), Class.countDocuments({ schoolId: s }),
    ]);
    const att = await handlers.attendance_summary(ctx, {});
    const month = thisMonth();
    const billed = await Challan.aggregate([{ $match: { schoolId: oid(s), month, status: { $ne: 'void' } } }, { $group: { _id: null, t: { $sum: '$total' } } }]);
    const { from, to } = range();
    const coll = await Payment.aggregate([{ $match: { schoolId: oid(s), status: 'confirmed', date: { $gte: from, $lt: to } } }, { $group: { _id: null, t: { $sum: '$amount' } } }]);
    const out = await Challan.aggregate([{ $match: { schoolId: oid(s), status: { $in: ['unpaid', 'partial'] } } }, { $group: { _id: null, t: { $sum: { $subtract: ['$total', '$paid'] } } } }]);
    return { active_students: students, families, staff, classes, today_attendance: att.overall, month, billed_this_month: billed[0]?.t || 0, collected_this_month: coll[0]?.t || 0, total_outstanding: out[0]?.t || 0 };
  },

  async fee_collection(ctx, { from, to }) {
    const r = range(from, to);
    const match = { schoolId: oid(ctx.schoolId), status: 'confirmed', date: { $gte: r.from, $lt: r.to } };
    const [byMethod, byDay] = await Promise.all([
      Payment.aggregate([{ $match: match }, { $group: { _id: '$method', total: { $sum: '$amount' }, count: { $sum: 1 } } }]),
      Payment.aggregate([{ $match: match }, { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$date' } }, total: { $sum: '$amount' } } }, { $sort: { _id: 1 } }]),
    ]);
    return { period: r.label, total: byMethod.reduce((a, b) => a + b.total, 0), receipts: byMethod.reduce((a, b) => a + b.count, 0), by_method: byMethod, by_day: byDay };
  },

  async list_defaulters(ctx, { limit = 10, class_name, min_amount = 1 }) {
    const cls = await findClass(ctx, class_name);
    const rows = await defaulters(ctx.schoolId, { minAmount: min_amount, classId: cls?._id });
    return {
      count: rows.length, total_due: rows.reduce((a, r) => a + r.due, 0),
      top: rows.slice(0, limit).map((r) => ({ guardian: r.family?.guardianName, phone: r.family?.phone, due: r.due, months: r.months, days_overdue: r.daysOverdue, risk: r.risk, children: r.children.map((c) => `${c.name} (${c.class}${c.section ? ` ${c.section}` : ''})`) })),
    };
  },

  async find_family(ctx, { query }) {
    const fams = await Family.find({ schoolId: ctx.schoolId, $or: [{ guardianName: rx(query) }, { cnic: rx(query) }, { phone: rx(query) }, { familyNo: String(query) }] }).limit(5).lean();
    const out = [];
    for (const f of fams) {
      const kids = await Student.find({ familyId: f._id, status: 'active' }).populate('classId', 'name').lean();
      const { challans, total } = await familyOutstanding(ctx.schoolId, f._id);
      out.push({ guardian: f.guardianName, cnic: f.cnic, phone: f.phone, outstanding: total, open_months: challans.map((c) => c.month), children: kids.map((k) => `${k.name} - ${k.classId?.name || ''} ${k.section || ''}`.trim()) });
    }
    return out.length ? out : { message: 'No family found' };
  },

  async family_ledger(ctx, { query }) {
    const f = await Family.findOne({ schoolId: ctx.schoolId, $or: [{ guardianName: rx(query) }, { cnic: rx(query) }, { phone: rx(query) }] }).lean();
    if (!f) return { message: 'No family found' };
    return ledgerFor(ctx, f._id, f.guardianName);
  },

  async my_fees(ctx) {
    return ledgerFor(ctx, ctx.familyId);
  },

  async my_children(ctx) {
    const kids = await findStudents(ctx, null, 10);
    return kids.map((k) => ({ name: k.name, class: k.classId?.name, section: k.section, roll_no: k.rollNo, status: k.status }));
  },

  async find_student(ctx, { query }) {
    const kids = await findStudents(ctx, query);
    const out = [];
    for (const k of kids) {
      const fam = await Family.findById(k.familyId).lean();
      out.push({ name: k.name, admission_no: k.admissionNo, roll_no: k.rollNo, class: k.classId?.name, section: k.section, status: k.status, guardian: fam?.guardianName, phone: fam?.phone, family_outstanding: fam?.balance, discount_percent: k.discountPercent, attendance_30d: await attendancePercent(ctx, k._id) });
    }
    return out.length ? out : { message: 'No student found' };
  },

  async student_attendance(ctx, { query, days = 30 }) {
    const kids = await findStudents(ctx, query, 3);
    const from = isoDay(addDays(today(), -days));
    const out = [];
    for (const k of kids) {
      const rows = await Attendance.find({ schoolId: ctx.schoolId, date: { $gte: from }, 'records.studentId': k._id }).select('date records').lean();
      const absences = rows.filter((r) => r.records.find((x) => String(x.studentId) === String(k._id))?.status === 'A').map((r) => r.date).sort();
      out.push({ name: k.name, class: k.classId?.name, summary: await attendancePercent(ctx, k._id, days), absent_dates: absences });
    }
    return out.length ? out : { message: 'No student found' };
  },

  async attendance_summary(ctx, { date, class_name }) {
    const d = date || today();
    const cls = await findClass(ctx, class_name);
    const f = { schoolId: ctx.schoolId, date: d };
    if (cls) f.classId = cls._id;
    const rows = await Attendance.find(f).populate('classId', 'name').lean();
    const per = rows.map((r) => {
      const c = { P: 0, A: 0, L: 0, LV: 0 };
      r.records.forEach((x) => { c[x.status] += 1; });
      return { class: `${r.classId?.name || ''} ${r.section || ''}`.trim(), present: c.P, absent: c.A, late: c.L, leave: c.LV };
    });
    const tot = per.reduce((a, r) => ({ p: a.p + r.present + r.late, n: a.n + r.present + r.absent + r.late + r.leave }), { p: 0, n: 0 });
    const active = await Student.countDocuments({ schoolId: ctx.schoolId, status: 'active' });
    return { date: d, classes_marked: per.length, overall: tot.n ? `${Math.round((tot.p / tot.n) * 100)}% present (${tot.p}/${tot.n} marked, ${active} enrolled)` : 'not marked yet', by_class: per };
  },

  async absent_students(ctx, { date, class_name }) {
    const d = date || today();
    const cls = await findClass(ctx, class_name);
    const f = { schoolId: ctx.schoolId, date: d };
    if (cls) f.classId = cls._id;
    const rows = await Attendance.find(f).populate('classId', 'name').populate('records.studentId', 'name').lean();
    const list = [];
    rows.forEach((r) => r.records.filter((x) => x.status === 'A').forEach((x) => list.push(`${x.studentId?.name} (${r.classId?.name}${r.section ? ` ${r.section}` : ''})`)));
    return { date: d, count: list.length, students: list };
  },

  async staff_attendance(ctx, { date }) {
    const d = date || today();
    const doc = await StaffAttendance.findOne({ schoolId: ctx.schoolId, date: d }).populate('records.staffId', 'name designation').lean();
    if (!doc) return { date: d, message: 'Staff attendance not marked' };
    const by = (s) => doc.records.filter((r) => r.status === s).map((r) => r.staffId?.name);
    return { date: d, present: by('P').length, late: by('L'), absent: by('A'), leave: by('LV') };
  },

  async exam_results(ctx, { query, exam_name }) {
    const kids = await findStudents(ctx, query, 3);
    const out = [];
    for (const k of kids) out.push({ name: k.name, class: k.classId?.name, results: await studentResults(ctx, k, exam_name) });
    return out.length ? out : { message: 'No student found' };
  },

  async class_toppers(ctx, { class_name, exam_name, limit = 5 }) {
    const cls = await findClass(ctx, class_name);
    if (!cls) return { message: `Class "${class_name}" not found` };
    const exam = await Exam.findOne({ schoolId: ctx.schoolId, ...(exam_name ? { name: rx(exam_name) } : {}), 'classes.classId': cls._id }).sort({ startDate: -1 }).lean();
    if (!exam) return { message: 'No exam found for this class' };
    const rows = await Mark.aggregate([
      { $match: { examId: exam._id, classId: cls._id } },
      { $group: { _id: '$studentId', obt: { $sum: '$obtained' }, max: { $sum: '$maxMarks' } } },
      { $project: { obt: 1, max: 1, pct: { $cond: [{ $gt: ['$max', 0] }, { $multiply: [{ $divide: ['$obt', '$max'] }, 100] }, 0] } } },
      { $sort: { pct: -1 } }, { $limit: limit },
    ]);
    const names = new Map((await Student.find({ _id: { $in: rows.map((r) => r._id) } }).lean()).map((s) => [String(s._id), s.name]));
    return { exam: exam.name, class: cls.name, toppers: rows.map((r, i) => ({ position: i + 1, name: names.get(String(r._id)), marks: `${r.obt}/${r.max}`, percent: Math.round(r.pct * 10) / 10 })) };
  },

  async upcoming_exams(ctx) {
    const f = { schoolId: ctx.schoolId, $or: [{ endDate: { $gte: dayStart(today()) } }, { startDate: { $gte: dayStart(today()) } }] };
    const exams = await Exam.find(f).populate('classes.classId', 'name').sort({ startDate: 1 }).limit(5).lean();
    return exams.map((e) => ({ name: e.name, starts: e.startDate?.toISOString().slice(0, 10), ends: e.endDate?.toISOString().slice(0, 10), classes: e.classes.map((c) => ({ class: c.classId?.name, datesheet: c.subjects.map((s) => `${s.name}${s.date ? ` on ${s.date.toISOString().slice(0, 10)}` : ''}`) })) }));
  },

  async class_strength(ctx) {
    const rows = await Student.aggregate([
      { $match: { schoolId: oid(ctx.schoolId), status: 'active' } },
      { $group: { _id: { c: '$classId', s: '$section' }, n: { $sum: 1 } } },
    ]);
    const cls = new Map((await Class.find({ schoolId: ctx.schoolId }).lean()).map((c) => [String(c._id), c.name]));
    return rows.map((r) => ({ class: cls.get(String(r._id.c)), section: r._id.s, students: r.n })).sort((a, b) => String(a.class).localeCompare(String(b.class)));
  },

  async fee_structure(ctx) {
    const cls = await Class.find({ schoolId: ctx.schoolId }).sort({ order: 1 }).lean();
    return cls.map((c) => ({ class: c.name, monthly_fee: c.monthlyFee, admission_fee: c.admissionFee }));
  },

  async payroll_summary(ctx, { month }) {
    const m = month || thisMonth();
    const slips = await Payslip.find({ schoolId: ctx.schoolId, month: m }).populate('staffId', 'name').lean();
    if (!slips.length) return { month: m, message: 'Payroll not generated for this month' };
    const sum = (k) => slips.reduce((a, s) => a + (s[k] || 0), 0);
    return { month: m, staff: slips.length, gross: sum('basic') + sum('allowances') + sum('bonus'), deductions: sum('absentDeduction') + sum('loanDeduction') + sum('otherDeduction'), net: sum('net'), paid: slips.filter((s) => s.status === 'paid').length, unpaid: slips.filter((s) => s.status !== 'paid').map((s) => s.staffId?.name) };
  },

  async expense_summary(ctx, { from, to }) {
    const r = range(from, to);
    const rows = await Expense.aggregate([{ $match: { schoolId: oid(ctx.schoolId), date: { $gte: r.from, $lt: r.to } } }, { $group: { _id: '$category', total: { $sum: '$amount' }, count: { $sum: 1 } } }, { $sort: { total: -1 } }]);
    return { period: r.label, total: rows.reduce((a, b) => a + b.total, 0), by_category: rows };
  },

  async profit_and_loss(ctx, { from, to }) {
    const r = range(from, to);
    const pl = await profitAndLoss(oid(ctx.schoolId), { from: r.from, to: r.to });
    return { period: r.label, income: pl.income.filter((a) => a.balance).map((a) => ({ account: a.name, amount: a.balance })), expenses: pl.expense.filter((a) => a.balance).map((a) => ({ account: a.name, amount: a.balance })), total_income: pl.totalIncome, total_expense: pl.totalExpense, net_profit: pl.net };
  },

  async compare_months(ctx, { month_a, month_b }) {
    const one = async (m) => {
      const [y, mo] = m.split('-').map(Number);
      const from = `${m}-01`;
      const to = isoDay(new Date(Date.UTC(y, mo, 0)));
      const [c, e, a] = await Promise.all([
        handlers.fee_collection(ctx, { from, to }), handlers.expense_summary(ctx, { from, to }), handlers.admissions_summary(ctx, { from, to }),
      ]);
      return { month: m, collected: c.total, expenses: e.total, new_admissions: a.new_admissions, withdrawals: a.withdrawals };
    };
    return [await one(month_a), await one(month_b)];
  },

  async admissions_summary(ctx, { from, to }) {
    const r = range(from, to);
    const s = ctx.schoolId;
    const [admitted, withdrawn, inquiries] = await Promise.all([
      Student.find({ schoolId: s, admissionDate: { $gte: r.from, $lt: r.to } }).populate('classId', 'name').lean(),
      Student.countDocuments({ schoolId: s, status: 'withdrawn', leftOn: { $gte: r.from, $lt: r.to } }),
      Inquiry.aggregate([{ $match: { schoolId: oid(s), createdAt: { $gte: r.from, $lt: r.to } } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    ]);
    return { period: r.label, new_admissions: admitted.length, admitted: admitted.slice(0, 20).map((a) => `${a.name} (${a.classId?.name})`), withdrawals: withdrawn, inquiries: Object.fromEntries(inquiries.map((i) => [i._id, i.n])) };
  },

  async open_tasks(ctx) {
    const tasks = await Task.find({ schoolId: ctx.schoolId, status: { $ne: 'done' } }).populate('assignedTo', 'name').sort({ dueDate: 1 }).limit(20).lean();
    return tasks.map((t) => ({ title: t.title, assigned_to: t.assignedTo?.name, due: t.dueDate?.toISOString().slice(0, 10), priority: t.priority, status: t.status, overdue: t.dueDate ? t.dueDate < new Date() : false }));
  },

  async diary(ctx, { date, class_name }) {
    const d = date || today();
    const f = { schoolId: ctx.schoolId, date: d };
    if (ctx.role === 'parent') {
      const kids = await findStudents(ctx, null, 10);
      f.$or = kids.map((k) => ({ classId: k.classId?._id, $or: [{ section: k.section }, { section: '' }, { section: null }] }));
      if (!kids.length) return [];
    } else {
      const cls = await findClass(ctx, class_name);
      if (cls) f.classId = cls._id;
    }
    const rows = await Diary.find(f).populate('classId', 'name').lean();
    return { date: d, entries: rows.map((r) => ({ class: `${r.classId?.name} ${r.section || ''}`.trim(), subject: r.subject, type: r.type, text: r.text })) };
  },

  async recent_announcements(ctx) {
    const f = { schoolId: ctx.schoolId };
    if (ctx.role === 'parent') f.audience = { $in: ['all_parents', 'everyone', 'class'] };
    const rows = await Announcement.find(f).sort({ createdAt: -1 }).limit(10).lean();
    return rows.map((a) => ({ title: a.title, body: a.body, date: a.createdAt.toISOString().slice(0, 10) }));
  },

  async pending_payment_proofs(ctx) {
    const rows = await Payment.find({ schoolId: ctx.schoolId, status: 'pending_review' }).populate('familyId', 'guardianName').lean();
    return { count: rows.length, items: rows.map((p) => ({ guardian: p.familyId?.guardianName, amount: p.amount, method: p.method, reference: p.reference, uploaded: p.createdAt })) };
  },
};

async function ledgerFor(ctx, familyId, guardian) {
  const { challans, total } = await familyOutstanding(ctx.schoolId, familyId);
  const pays = await Payment.find({ schoolId: ctx.schoolId, familyId, status: 'confirmed' }).sort({ date: -1 }).limit(6).lean();
  return {
    guardian, total_due: total,
    open_challans: challans.map((c) => ({ month: c.month, challan_no: c.challanNo, bill_consumer_no: c.consumerNo, total: c.total, paid: c.paid, due_date: c.dueDate?.toISOString().slice(0, 10) })),
    last_payments: pays.map((p) => ({ date: p.date.toISOString().slice(0, 10), amount: p.amount, method: p.method, receipt: p.receiptNo })),
  };
}

export async function runTool(ctx, name, input) {
  const allowed = (ctx.role === 'parent' ? PARENT_TOOLS : OWNER_TOOLS).some((t) => t.name === name);
  if (!allowed || !handlers[name]) throw new Error(`Tool ${name} is not available`);
  return handlers[name](ctx, input || {});
}
