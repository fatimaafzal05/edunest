import { Router } from 'express';
import {
  Class, Timetable, Attendance, StaffAttendance, Student, Staff, Exam, Mark, Remark, Diary, School, Family,
} from '../models/index.js';
import { requirePerm, teacherAllowed, sectionFilter } from '../middleware/auth.js';
import { asyncH, audit, today, gradeFor, HttpError } from '../utils/helpers.js';
import { notify } from '../services/whatsapp.js';
import { crud } from './crud.js';

const r = Router();

r.use('/classes', crud(Class, { module: 'classes', sort: { order: 1, name: 1 }, populate: [{ path: 'sections.teacherId', select: 'name' }] }));
r.use('/timetables', crud(Timetable, { module: 'classes', filters: ['classId', 'section'] }));

// ---------- Student attendance ----------
// Returns the register for a class/section/date: every active student with their status (if marked).
r.get('/attendance/sheet', requirePerm('attendance.view'), asyncH(async (req, res) => {
  const { classId, section = '', date = today() } = req.query;
  if (!teacherAllowed(req.user, classId, section)) throw new HttpError(403, 'Not your section');
  const students = await Student.find({ schoolId: req.schoolId, classId, status: 'active', ...(section ? { section } : {}) }).sort({ rollNo: 1, name: 1 }).lean();
  const sheet = await Attendance.findOne({ schoolId: req.schoolId, classId, section, date }).lean();
  const map = new Map((sheet?.records || []).map((x) => [String(x.studentId), x.status]));
  res.json({ date, classId, section, marked: !!sheet, students: students.map((s) => ({ _id: s._id, name: s.name, rollNo: s.rollNo, status: map.get(String(s._id)) || null })) });
}));

async function sendAbsenceAlerts(req, classId, date, absentIds) {
  const school = await School.findById(req.schoolId).lean();
  if (!school.settings.absenceAlerts || !absentIds.length) return 0;
  const kids = await Student.find({ _id: { $in: absentIds } }).populate('familyId').populate('classId', 'name').lean();
  for (const k of kids) {
    const to = k.familyId?.whatsapp || k.familyId?.phone;
    if (!to) continue;
    await notify(req.schoolId, {
      to, kind: 'absence', meta: { studentId: k._id, date },
      body: `${school.name}: ${k.name} (${k.classId?.name}) is marked ABSENT today, ${date}. If this is a leave, please reply with the reason.\n${k.name} آج ${date} کو غیر حاضر ہے۔`,
    });
  }
  return kids.length;
}

// Save a full register. Only newly-absent students trigger parent alerts.
r.post('/attendance', requirePerm('attendance.mark'), asyncH(async (req, res) => {
  const { classId, section = '', date = today(), records } = req.body;
  if (!teacherAllowed(req.user, classId, section)) throw new HttpError(403, 'Not your section');
  const existing = await Attendance.findOne({ schoolId: req.schoolId, classId, section, date });
  if (existing && date !== today() && !req.user.permissions.includes('attendance.edit') && !req.user.permissions.includes('*')) {
    throw new HttpError(403, 'Editing past attendance needs attendance.edit');
  }
  const before = new Map((existing?.records || []).map((x) => [String(x.studentId), x.status]));
  const recs = records.filter((x) => x.status).map((x) => ({ studentId: x.studentId, status: x.status, method: x.method || 'manual', at: new Date() }));
  const doc = await Attendance.findOneAndUpdate(
    { schoolId: req.schoolId, classId, section, date },
    { records: recs, markedBy: req.user._id, campusId: req.body.campusId },
    { upsert: true, new: true },
  );
  const newlyAbsent = recs.filter((x) => x.status === 'A' && before.get(String(x.studentId)) !== 'A').map((x) => x.studentId);
  const alerts = await sendAbsenceAlerts(req, classId, date, newlyAbsent);
  if (existing) await audit(req, 'attendance_edit', 'attendance', doc._id, { date, classId, section });
  res.json({ ok: true, saved: recs.length, alerts });
}));

// QR card scan: marks one student present (or late after the cut-off).
r.post('/attendance/scan', requirePerm('attendance.mark'), asyncH(async (req, res) => {
  const { token, lateAfter = '08:15' } = req.body;
  const s = await Student.findOne({ schoolId: req.schoolId, qrToken: token, status: 'active' }).populate('classId', 'name').lean();
  if (!s) throw new HttpError(404, 'Unknown or inactive card');
  const date = today();
  const now = new Date();
  const hhmm = now.toTimeString().slice(0, 5);
  const status = hhmm > lateAfter ? 'L' : 'P';
  const section = s.section || '';
  const doc = await Attendance.findOneAndUpdate(
    { schoolId: req.schoolId, classId: s.classId._id, section, date },
    { $setOnInsert: { markedBy: req.user._id } },
    { upsert: true, new: true },
  );
  const rec = doc.records.find((x) => String(x.studentId) === String(s._id));
  if (rec) { rec.status = status; rec.method = 'qr'; rec.at = now; } else doc.records.push({ studentId: s._id, status, method: 'qr', at: now });
  await doc.save();
  res.json({ student: { name: s.name, class: s.classId.name, section }, status, time: hhmm });
}));

// Mark everyone not yet scanned as absent (end of scanning window) and alert parents.
r.post('/attendance/close-day', requirePerm('attendance.mark'), asyncH(async (req, res) => {
  const date = req.body.date || today();
  const students = await Student.find({ schoolId: req.schoolId, status: 'active' }).select('classId section').lean();
  let absent = 0;
  const groups = new Map();
  students.forEach((s) => {
    const k = `${s.classId}|${s.section || ''}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(s._id);
  });
  for (const [k, ids] of groups) {
    const [classId, section] = k.split('|');
    const doc = await Attendance.findOneAndUpdate({ schoolId: req.schoolId, classId, section, date }, { $setOnInsert: { markedBy: req.user._id } }, { upsert: true, new: true });
    const have = new Set(doc.records.map((x) => String(x.studentId)));
    const missing = ids.filter((id) => !have.has(String(id)));
    missing.forEach((id) => doc.records.push({ studentId: id, status: 'A', method: 'auto', at: new Date() }));
    await doc.save();
    absent += missing.length;
    await sendAbsenceAlerts(req, classId, date, missing);
  }
  res.json({ date, markedAbsent: absent });
}));

r.get('/attendance/report', requirePerm('attendance.view'), asyncH(async (req, res) => {
  const { from, to = today(), classId } = req.query;
  const q = { schoolId: req.schoolId, date: { $gte: from || to.slice(0, 8) + '01', $lte: to } };
  if (classId) q.classId = classId;
  const sf = sectionFilter(req.user);
  const rows = await Attendance.find(sf ? { $and: [q, sf] } : q).populate('records.studentId', 'name rollNo').populate('classId', 'name').lean();
  const per = new Map();
  rows.forEach((d) => d.records.forEach((x) => {
    const k = String(x.studentId?._id);
    if (!per.has(k)) per.set(k, { name: x.studentId?.name, class: d.classId?.name, section: d.section, P: 0, A: 0, L: 0, LV: 0 });
    per.get(k)[x.status] += 1;
  }));
  res.json([...per.values()].map((p) => ({ ...p, percent: Math.round(((p.P + p.L) / Math.max(1, p.P + p.A + p.L + p.LV)) * 100) })).sort((a, b) => a.percent - b.percent));
}));

// ---------- Staff attendance ----------
r.get('/staff-attendance', requirePerm('staffAttendance.view'), asyncH(async (req, res) => {
  const date = req.query.date || today();
  const staff = await Staff.find({ schoolId: req.schoolId, status: 'active' }).sort({ name: 1 }).lean();
  const doc = await StaffAttendance.findOne({ schoolId: req.schoolId, date }).lean();
  const map = new Map((doc?.records || []).map((x) => [String(x.staffId), x]));
  res.json({ date, staff: staff.map((s) => ({ _id: s._id, name: s.name, designation: s.designation, ...(map.get(String(s._id)) || {}), staffId: s._id })) });
}));

r.post('/staff-attendance', requirePerm('staffAttendance.mark'), asyncH(async (req, res) => {
  const { date = today(), records } = req.body;
  await StaffAttendance.findOneAndUpdate({ schoolId: req.schoolId, date }, { records: records.filter((x) => x.status) }, { upsert: true });
  res.json({ ok: true });
}));

// ---------- Exams ----------
r.use('/exams', crud(Exam, { module: 'exams', sort: { startDate: -1 }, populate: [{ path: 'classes.classId', select: 'name' }] }));

r.get('/exams/:id/marks', requirePerm('exams.view'), asyncH(async (req, res) => {
  const { classId, section, subject } = req.query;
  if (!teacherAllowed(req.user, classId, section)) throw new HttpError(403, 'Not your section');
  const exam = await Exam.findOne({ _id: req.params.id, schoolId: req.schoolId }).lean();
  const subj = exam?.classes.find((c) => String(c.classId) === String(classId))?.subjects.find((s) => s.name === subject);
  const students = await Student.find({ schoolId: req.schoolId, classId, status: 'active', ...(section ? { section } : {}) }).sort({ rollNo: 1, name: 1 }).lean();
  const marks = await Mark.find({ examId: req.params.id, classId, subject }).lean();
  const map = new Map(marks.map((m) => [String(m.studentId), m]));
  res.json({ maxMarks: subj?.maxMarks || 100, students: students.map((s) => ({ _id: s._id, name: s.name, rollNo: s.rollNo, obtained: map.get(String(s._id))?.obtained ?? '', absent: map.get(String(s._id))?.absent || false })) });
}));

r.post('/exams/:id/marks', requirePerm('exams.marks'), asyncH(async (req, res) => {
  const { classId, section, subject, maxMarks, entries } = req.body;
  if (!teacherAllowed(req.user, classId, section)) throw new HttpError(403, 'Not your section');
  const exam = await Exam.findOne({ _id: req.params.id, schoolId: req.schoolId });
  if (!exam) throw new HttpError(404, 'Exam not found');
  if (exam.published && !req.user.permissions.includes('exams.publish') && !req.user.permissions.includes('*')) throw new HttpError(403, 'Results are published; ask an admin to edit');
  let changed = 0;
  for (const e of entries) {
    if (e.obtained === '' && !e.absent) continue;
    const obtained = e.absent ? 0 : Math.min(Number(e.obtained), maxMarks);
    const prev = await Mark.findOneAndUpdate(
      { examId: exam._id, studentId: e.studentId, subject },
      { schoolId: req.schoolId, classId, section, obtained, maxMarks, absent: !!e.absent, enteredBy: req.user._id },
      { upsert: true },
    );
    if (prev && prev.obtained !== obtained) {
      changed += 1;
      await audit(req, 'mark_edit', 'exams', prev._id, { student: e.studentId, subject, from: prev.obtained, to: obtained });
    }
  }
  res.json({ ok: true, edited: changed });
}));

// Broadsheet + positions for a class; also powers report cards.
async function results(schoolId, examId, classId, section) {
  const school = await School.findById(schoolId).lean();
  const exam = await Exam.findOne({ _id: examId, schoolId }).populate('classes.classId', 'name').lean();
  if (!exam) throw new HttpError(404, 'Exam not found');
  const cls = exam.classes.find((c) => String(c.classId?._id) === String(classId));
  const students = await Student.find({ schoolId, classId, status: 'active', ...(section ? { section } : {}) }).populate('familyId', 'guardianName').lean();
  const marks = await Mark.find({ examId, studentId: { $in: students.map((s) => s._id) } }).lean();
  const remarks = await Remark.find({ examId, studentId: { $in: students.map((s) => s._id) } }).lean();
  const pass = school.settings.passingPercent;
  const rows = students.map((s) => {
    const m = marks.filter((x) => String(x.studentId) === String(s._id));
    const subjects = (cls?.subjects || []).map((sub) => {
      const mk = m.find((x) => x.subject === sub.name);
      const pct = mk && sub.maxMarks ? (mk.obtained / sub.maxMarks) * 100 : null;
      return { subject: sub.name, max: sub.maxMarks, obtained: mk ? (mk.absent ? 'A' : mk.obtained) : null, grade: pct == null ? '-' : gradeFor(pct, school.settings.gradeBands), passed: pct == null ? null : pct >= (sub.passMarks ? (sub.passMarks / sub.maxMarks) * 100 : pass) };
    });
    const obt = m.reduce((a, x) => a + (x.obtained || 0), 0);
    const max = subjects.reduce((a, x) => a + (x.obtained != null ? x.max : 0), 0);
    const percent = max ? Math.round((obt / max) * 1000) / 10 : 0;
    return {
      studentId: s._id, name: s.name, rollNo: s.rollNo, admissionNo: s.admissionNo, guardian: s.familyId?.guardianName, section: s.section,
      subjects, obtained: obt, max, percent, grade: gradeFor(percent, school.settings.gradeBands),
      status: subjects.some((x) => x.passed === false) ? 'Fail' : 'Pass',
      remark: remarks.find((x) => String(x.studentId) === String(s._id))?.text,
    };
  }).sort((a, b) => b.percent - a.percent);
  let pos = 0; let last = null;
  rows.forEach((row, i) => { if (row.percent !== last) { pos = i + 1; last = row.percent; } row.position = row.max ? pos : null; });
  return { exam: { _id: exam._id, name: exam.name, published: exam.published }, class: cls?.classId?.name, section, school: { name: school.name, address: school.address, phone: school.phone, logoUrl: school.logoUrl }, rows };
}
export { results as examResults };

r.get('/exams/:id/results', requirePerm('exams.view'), asyncH(async (req, res) => {
  if (!teacherAllowed(req.user, req.query.classId, req.query.section)) throw new HttpError(403, 'Not your section');
  res.json(await results(req.schoolId, req.params.id, req.query.classId, req.query.section));
}));

r.put('/exams/:id/remarks/:studentId', requirePerm('exams.marks'), asyncH(async (req, res) => {
  await Remark.updateOne({ schoolId: req.schoolId, examId: req.params.id, studentId: req.params.studentId }, { text: req.body.text, aiGenerated: false }, { upsert: true });
  res.json({ ok: true });
}));

// Publish results and optionally WhatsApp a summary to every parent.
r.post('/exams/:id/publish', requirePerm('exams.publish'), asyncH(async (req, res) => {
  const exam = await Exam.findOneAndUpdate({ _id: req.params.id, schoolId: req.schoolId }, { published: true }, { new: true });
  let sent = 0;
  if (req.body.notify) {
    for (const c of exam.classes) {
      const { rows } = await results(req.schoolId, exam._id, c.classId);
      for (const row of rows.filter((x) => x.max)) {
        const st = await Student.findById(row.studentId).populate('familyId').lean();
        const to = st.familyId?.whatsapp || st.familyId?.phone;
        if (!to) continue;
        await notify(req.schoolId, { to, kind: 'result', meta: { examId: exam._id, studentId: row.studentId }, body: `${exam.name} result for ${row.name}: ${row.obtained}/${row.max} (${row.percent}%), grade ${row.grade}, position ${row.position}. Full report card is in the parent app.` });
        sent += 1;
      }
    }
  }
  await audit(req, 'publish', 'exams', exam._id, { name: exam.name, notified: sent });
  res.json({ ok: true, notified: sent });
}));

// ---------- Diary / homework ----------
r.get('/diary', requirePerm('diary.view'), asyncH(async (req, res) => {
  const q = { schoolId: req.schoolId, date: req.query.date || today() };
  if (req.query.classId) q.classId = req.query.classId;
  const sf = sectionFilter(req.user);
  const rows = await Diary.find(sf ? { $and: [q, sf] } : q).populate('classId', 'name').populate('postedBy', 'name').sort({ createdAt: -1 }).lean();
  const famCounts = await Promise.all(rows.map((d) => Student.distinct('familyId', { classId: d.classId?._id, status: 'active', ...(d.section ? { section: d.section } : {}) })));
  res.json(rows.map((d, i) => ({ ...d, seenCount: d.seenBy?.length || 0, families: famCounts[i].length })));
}));

r.post('/diary', requirePerm('diary.create'), asyncH(async (req, res) => {
  const { classId, section } = req.body;
  if (!teacherAllowed(req.user, classId, section)) throw new HttpError(403, 'Not your section');
  const d = await Diary.create({ ...req.body, schoolId: req.schoolId, date: req.body.date || today(), postedBy: req.user._id });
  if (req.body.whatsapp) {
    const cls = await Class.findById(classId).lean();
    const fams = await Family.find({ _id: { $in: await Student.distinct('familyId', { classId, status: 'active', ...(section ? { section } : {}) }) } }).lean();
    for (const f of fams) await notify(req.schoolId, { to: f.whatsapp || f.phone, kind: 'diary', body: `Diary ${d.date} - ${cls.name}${section ? ` ${section}` : ''}${d.subject ? ` (${d.subject})` : ''}:\n${d.text}` });
  }
  res.status(201).json(d);
}));

r.delete('/diary/:id', requirePerm('diary.delete'), asyncH(async (req, res) => {
  await Diary.deleteOne({ _id: req.params.id, schoolId: req.schoolId });
  res.json({ ok: true });
}));

export default r;
