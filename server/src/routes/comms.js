import { Router } from 'express';
import { Announcement, Thread, Task, Outbox, Student, Family, Staff, School } from '../models/index.js';
import { requirePerm } from '../middleware/auth.js';
import { asyncH, audit, HttpError } from '../utils/helpers.js';
import { notify } from '../services/whatsapp.js';
import { crud } from './crud.js';

const r = Router();

// ---------- Announcements / circulars ----------
r.get('/announcements', requirePerm('announcements.view'), asyncH(async (req, res) => {
  res.json(await Announcement.find({ schoolId: req.schoolId }).populate('createdBy', 'name').sort({ createdAt: -1 }).limit(200).lean());
}));

r.post('/announcements', requirePerm('announcements.create'), asyncH(async (req, res) => {
  const a = await Announcement.create({ ...req.body, schoolId: req.schoolId, createdBy: req.user._id });
  let sent = 0;
  if (a.channels.some((c) => c !== 'app')) {
    if (!req.user.permissions.includes('*') && !req.user.permissions.includes('announcements.send')) throw new HttpError(403, 'You can post in the app but not send WhatsApp/SMS');
    const school = await School.findById(req.schoolId).lean();
    let phones = [];
    if (a.audience === 'staff' || a.audience === 'everyone') {
      phones.push(...(await Staff.find({ schoolId: req.schoolId, status: 'active' }).lean()).map((s) => s.phone));
    }
    if (a.audience !== 'staff') {
      const sf = { schoolId: req.schoolId, status: 'active', ...(a.audience === 'class' ? { classId: { $in: a.classIds } } : {}) };
      const fams = await Family.find({ _id: { $in: await Student.distinct('familyId', sf) } }).lean();
      phones.push(...fams.map((f) => f.whatsapp || f.phone));
    }
    phones = [...new Set(phones.filter(Boolean))];
    const body = `${school.name}\n*${a.title}*\n\n${a.body}${a.bodyUrdu ? `\n\n${a.bodyUrdu}` : ''}`;
    for (const ch of a.channels.filter((c) => c !== 'app')) {
      for (const p of phones) { await notify(req.schoolId, { to: p, body, kind: 'circular', channel: ch === 'sms' ? 'sms' : 'whatsapp', meta: { announcementId: a._id } }); sent += 1; }
    }
    a.sentAt = new Date(); a.sentCount = sent;
    await a.save();
  }
  await audit(req, 'create', 'announcements', a._id, { title: a.title, sent });
  res.status(201).json(a);
}));

r.delete('/announcements/:id', requirePerm('announcements.create'), asyncH(async (req, res) => {
  await Announcement.deleteOne({ _id: req.params.id, schoolId: req.schoolId });
  res.json({ ok: true });
}));

// ---------- Parent-teacher helpdesk ----------
r.get('/threads', requirePerm('helpdesk.view'), asyncH(async (req, res) => {
  const q = { schoolId: req.schoolId };
  if (req.query.status) q.status = req.query.status;
  // Without assign permission, staff only see threads assigned to them.
  if (!req.user.permissions.includes('*') && !req.user.permissions.includes('helpdesk.assign')) q.assignedTo = req.user._id;
  res.json(await Thread.find(q).populate('familyId', 'guardianName').populate('studentId', 'name').populate('assignedTo', 'name').sort({ lastMessageAt: -1 }).limit(300).lean());
}));

r.post('/threads/:id/reply', requirePerm('helpdesk.reply'), asyncH(async (req, res) => {
  const q = { _id: req.params.id, schoolId: req.schoolId };
  if (!req.user.permissions.includes('*') && !req.user.permissions.includes('helpdesk.assign')) q.assignedTo = req.user._id;
  const t = await Thread.findOne(q);
  if (!t) throw new HttpError(404, 'Thread not found');
  t.messages.push({ from: 'staff', userId: req.user._id, name: req.user.name, text: req.body.text });
  t.lastMessageAt = new Date();
  if (req.body.close) t.status = 'closed';
  await t.save();
  res.json(t);
}));

r.post('/threads/:id/assign', requirePerm('helpdesk.assign'), asyncH(async (req, res) => {
  const t = await Thread.findOneAndUpdate({ _id: req.params.id, schoolId: req.schoolId }, { assignedTo: req.body.userId, status: 'open' }, { new: true });
  await audit(req, 'assign', 'helpdesk', t._id, { to: req.body.userId });
  res.json(t);
}));

// ---------- Tasks ----------
r.use('/tasks', crud(Task, {
  module: 'tasks', sort: { status: 1, dueDate: 1 }, filters: ['status', 'assignedTo'],
  populate: [{ path: 'assignedTo', select: 'name' }, { path: 'createdBy', select: 'name' }],
  beforeCreate: async (d, req) => ({ ...d, createdBy: req.user._id }),
}));

// ---------- Outbox (every WhatsApp / SMS the system sent) ----------
r.get('/outbox', requirePerm('announcements.view'), asyncH(async (req, res) => {
  const q = { schoolId: req.schoolId };
  if (req.query.status) q.status = req.query.status;
  if (req.query.kind) q.kind = req.query.kind;
  res.json(await Outbox.find(q).sort({ createdAt: -1 }).limit(500).lean());
}));

export default r;
