// Extra AI-powered features on top of the assistant.
import { generateJSON, generateText } from './assistant.js';
import { runTool } from './tools.js';
import { Mark, Student, Exam, Remark, School, Attendance } from '../../models/index.js';
import { gradeFor, money } from '../../utils/helpers.js';

/** Personalised report-card remarks for every student in a class for an exam. */
export async function reportCardRemarks(schoolId, { examId, classId, section, tone = 'encouraging' }) {
  const exam = await Exam.findOne({ _id: examId, schoolId }).lean();
  if (!exam) throw new Error('Exam not found');
  const school = await School.findById(schoolId).lean();
  const sf = { schoolId, classId, status: 'active' };
  if (section) sf.section = section;
  const students = await Student.find(sf).lean();
  const marks = await Mark.find({ examId, studentId: { $in: students.map((s) => s._id) } }).lean();

  const since = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
  const att = await Attendance.find({ schoolId, classId, date: { $gte: since } }).lean();

  const data = students.map((s) => {
    const m = marks.filter((x) => String(x.studentId) === String(s._id));
    const obt = m.reduce((a, x) => a + (x.obtained || 0), 0);
    const max = m.reduce((a, x) => a + (x.maxMarks || 0), 0);
    const pct = max ? Math.round((obt / max) * 100) : null;
    const recs = att.flatMap((d) => d.records.filter((r) => String(r.studentId) === String(s._id)));
    const present = recs.filter((r) => r.status === 'P' || r.status === 'L').length;
    return {
      id: String(s._id), name: s.name, percent: pct, grade: pct == null ? null : gradeFor(pct, school.settings.gradeBands),
      subjects: m.map((x) => `${x.subject}: ${x.absent ? 'absent' : `${x.obtained}/${x.maxMarks}`}`),
      attendance: recs.length ? `${Math.round((present / recs.length) * 100)}%` : 'n/a',
    };
  }).filter((d) => d.percent != null);
  if (!data.length) return { count: 0, remarks: [] };

  const out = await generateJSON({
    system: 'You write short report-card remarks for a Pakistani K-12 school. Each remark is 1-2 sentences, specific to the student\'s strongest and weakest subjects and attendance, respectful, and gives one concrete suggestion. Do not mention exact percentages. Write in English.',
    prompt: `Exam: ${exam.name}. Tone: ${tone}.\nStudents:\n${JSON.stringify(data)}`,
    schema: {
      type: 'object',
      properties: { remarks: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, remark: { type: 'string' } }, required: ['id', 'remark'], additionalProperties: false } } },
      required: ['remarks'], additionalProperties: false,
    },
  });
  const valid = new Set(data.map((d) => d.id));
  const remarks = out.remarks.filter((r) => valid.has(r.id));
  for (const r of remarks) {
    await Remark.updateOne({ schoolId, examId, studentId: r.id }, { text: r.remark, aiGenerated: true }, { upsert: true });
  }
  return { count: remarks.length, remarks };
}

/** Draft a circular in English and Urdu from a few bullet points. */
export async function draftCircular(schoolId, { points, audience = 'parents' }) {
  const school = await School.findById(schoolId).lean();
  return generateJSON({
    system: `You write school circulars for ${school.name}, a private school in Pakistan. Be clear, polite and brief (under 120 words). Provide an English version and a natural Urdu version in Urdu script (not a word-for-word translation). No markdown.`,
    prompt: `Audience: ${audience}. Points to cover:\n${points}`,
    schema: {
      type: 'object',
      properties: { title: { type: 'string' }, english: { type: 'string' }, urdu: { type: 'string' } },
      required: ['title', 'english', 'urdu'], additionalProperties: false,
    },
  });
}

/** Personalised fee reminder for one defaulter family; tone scales with how late they are. */
export async function draftFeeReminder(schoolId, defaulter, lang = 'roman_urdu') {
  const school = await School.findById(schoolId).lean();
  const langLine = { english: 'English', urdu: 'Urdu script', roman_urdu: 'Roman Urdu (Urdu in English letters)' }[lang] || 'English';
  return generateText({
    system: `You write WhatsApp fee reminders for ${school.name}. Under 60 words, in ${langLine}. Polite and respectful to the guardian; firmer if the dues are more than 60 days old, but never threatening. Include the amount due and the months. End with the school name. Plain text only.`,
    prompt: JSON.stringify({ guardian: defaulter.family?.guardianName, children: defaulter.children.map((c) => c.name), amount_due: money(defaulter.due), months: defaulter.months, days_overdue: defaulter.daysOverdue }),
  });
}

/** Weekly owner summary built from the same read-only tools the assistant uses. */
export async function weeklySummary(schoolId) {
  const ctx = { schoolId, role: 'owner' };
  const to = new Date().toISOString().slice(0, 10);
  const from = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
  const [overview, fees, expenses, admissions, defaulters, tasks] = await Promise.all([
    runTool(ctx, 'school_overview', {}), runTool(ctx, 'fee_collection', { from, to }), runTool(ctx, 'expense_summary', { from, to }),
    runTool(ctx, 'admissions_summary', { from, to }), runTool(ctx, 'list_defaulters', { limit: 5 }), runTool(ctx, 'open_tasks', {}),
  ]);
  const school = await School.findById(schoolId).lean();
  const text = await generateText({
    system: `You write the Monday WhatsApp summary for the owner of ${school.name}. Plain text, under 180 words, short lines, amounts as "Rs 12,500". Sections: Fees, Attendance, Admissions, Expenses, Watch list (top defaulters, overdue tasks). End with one suggested action for this week.`,
    prompt: JSON.stringify({ period: `${from} to ${to}`, overview, fees: { total: fees.total, receipts: fees.receipts }, expenses: { total: expenses.total, top: expenses.by_category.slice(0, 3) }, admissions, defaulters: { count: defaulters.count, total_due: defaulters.total_due, top: defaulters.top }, tasks: tasks.filter((t) => t.overdue) }),
  });
  return { text, data: { overview, fees, expenses, admissions } };
}

/** Classify an inbound parent message for routing in the helpdesk / Chatwoot. */
export async function classifyMessage(text) {
  return generateJSON({
    system: 'Classify a message a parent sent to a school. "intent" is one of: fee, attendance, results, homework, leave, complaint, admission, general. "needs_human" is true for complaints, leave requests, anything urgent, emotional, about safety/health, or that asks the school to change or do something. "urgency" is low, normal or high.',
    prompt: text,
    schema: {
      type: 'object',
      properties: { intent: { type: 'string', enum: ['fee', 'attendance', 'results', 'homework', 'leave', 'complaint', 'admission', 'general'] }, needs_human: { type: 'boolean' }, urgency: { type: 'string', enum: ['low', 'normal', 'high'] } },
      required: ['intent', 'needs_human', 'urgency'], additionalProperties: false,
    },
  });
}
