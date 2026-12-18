import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { School, Campus, Role, User, AcademicSession, Student, Family } from '../models/index.js';
import { requirePerm } from '../middleware/auth.js';
import { MODULES, ALL_PERMISSIONS } from '../config/permissions.js';
import { asyncH, audit, pick } from '../utils/helpers.js';
import { crud } from './crud.js';

const r = Router();

r.get('/settings', asyncH(async (req, res) => res.json(await School.findById(req.schoolId).lean())));

r.put('/settings', requirePerm('settings.edit'), asyncH(async (req, res) => {
  const data = pick(req.body, ['name', 'phone', 'email', 'address', 'city', 'logoUrl', 'ownerPhone', 'settings']);
  const school = await School.findByIdAndUpdate(req.schoolId, data, { new: true, runValidators: true });
  await audit(req, 'update', 'settings', req.schoolId, { fields: Object.keys(data) });
  res.json(school);
}));

r.get('/permissions', (req, res) => res.json({ modules: MODULES, all: ALL_PERMISSIONS, count: ALL_PERMISSIONS.length }));

r.use('/campuses', crud(Campus, { module: 'campuses', sort: { name: 1 } }));
r.use('/sessions', crud(AcademicSession, { module: 'sessions', sort: { startDate: -1 } }));

r.post('/sessions/:id/current', requirePerm('sessions.edit'), asyncH(async (req, res) => {
  await AcademicSession.updateMany({ schoolId: req.schoolId }, { current: false });
  await AcademicSession.updateOne({ _id: req.params.id, schoolId: req.schoolId }, { current: true });
  res.json({ ok: true });
}));

// Roles
r.get('/roles', requirePerm('settings.roles', 'settings.users'), asyncH(async (req, res) => res.json(await Role.find({ schoolId: req.schoolId }).sort({ name: 1 }).lean())));
r.post('/roles', requirePerm('settings.roles'), asyncH(async (req, res) => {
  const perms = (req.body.permissions || []).filter((p) => ALL_PERMISSIONS.includes(p));
  const role = await Role.create({ schoolId: req.schoolId, name: req.body.name, permissions: perms });
  await audit(req, 'create', 'roles', role._id, { name: role.name, count: perms.length });
  res.status(201).json(role);
}));
r.put('/roles/:id', requirePerm('settings.roles'), asyncH(async (req, res) => {
  const perms = (req.body.permissions || []).filter((p) => ALL_PERMISSIONS.includes(p) || p === '*');
  const role = await Role.findOneAndUpdate({ _id: req.params.id, schoolId: req.schoolId }, { name: req.body.name, permissions: perms }, { new: true });
  if (!role) return res.status(404).json({ error: 'Not found' });
  await User.updateMany({ schoolId: req.schoolId, roleId: role._id }, { permissions: role.permissions });
  await audit(req, 'update', 'roles', role._id, { name: role.name, count: perms.length });
  res.json(role);
}));

// Users (staff logins)
r.get('/users', requirePerm('settings.users'), asyncH(async (req, res) => {
  res.json(await User.find({ schoolId: req.schoolId, role: { $ne: 'parent' } }).populate('staffId', 'name designation').sort({ name: 1 }).lean());
}));

r.post('/users', requirePerm('settings.users'), asyncH(async (req, res) => {
  const { name, email, phone, password, roleId, staffId, sectionScopes, campusIds } = req.body;
  const role = await Role.findOne({ _id: roleId, schoolId: req.schoolId });
  if (!role) return res.status(400).json({ error: 'Pick a role' });
  if (role.name === 'owner' && req.user.role !== 'owner') return res.status(403).json({ error: 'Only the owner can create owners' });
  if (!password || password.length < 8) return res.status(400).json({ error: 'Password must be 8+ characters' });
  const user = await User.create({
    schoolId: req.schoolId, name, email, phone, password: await bcrypt.hash(password, 10),
    role: role.name, roleId: role._id, permissions: role.permissions, staffId, sectionScopes, campusIds,
  });
  await audit(req, 'create', 'users', user._id, { name, role: role.name });
  res.status(201).json({ ...user.toObject(), password: undefined });
}));

r.put('/users/:id', requirePerm('settings.users'), asyncH(async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, schoolId: req.schoolId });
  if (!user) return res.status(404).json({ error: 'Not found' });
  if (user.role === 'owner' && req.user.role !== 'owner') return res.status(403).json({ error: 'Only the owner can edit owners' });
  Object.assign(user, pick(req.body, ['name', 'email', 'phone', 'active', 'staffId', 'sectionScopes', 'campusIds']));
  if (req.body.roleId) {
    const role = await Role.findOne({ _id: req.body.roleId, schoolId: req.schoolId });
    if (role) Object.assign(user, { role: role.name, roleId: role._id, permissions: role.permissions });
  }
  if (req.body.password) {
    user.password = await bcrypt.hash(req.body.password, 10);
    user.tokenVersion += 1;
  }
  if (req.body.active === false) user.tokenVersion += 1;
  await user.save();
  await audit(req, 'update', 'users', user._id, { name: user.name, active: user.active });
  res.json({ ok: true });
}));

r.post('/users/:id/logout-all', requirePerm('settings.users'), asyncH(async (req, res) => {
  await User.updateOne({ _id: req.params.id, schoolId: req.schoolId }, { $inc: { tokenVersion: 1 } });
  await audit(req, 'logout_all', 'users', req.params.id);
  res.json({ ok: true });
}));

// Create / reset parent portal logins for families (login = guardian CNIC).
r.post('/parent-logins', requirePerm('settings.users'), asyncH(async (req, res) => {
  const { familyIds, defaultPassword } = req.body;
  if (!defaultPassword || defaultPassword.length < 8) return res.status(400).json({ error: 'Default password must be 8+ characters' });
  const fams = await Family.find({ schoolId: req.schoolId, ...(familyIds?.length ? { _id: { $in: familyIds } } : {}) });
  let created = 0; let skipped = 0;
  const hash = await bcrypt.hash(defaultPassword, 10);
  for (const f of fams) {
    const cnic = (f.cnic || '').replace(/\D/g, '');
    if (!cnic || !(await Student.exists({ familyId: f._id, status: 'active' }))) { skipped += 1; continue; }
    const exists = await User.findOne({ cnic });
    if (exists) { skipped += 1; continue; }
    await User.create({ schoolId: req.schoolId, name: f.guardianName, cnic, phone: f.phone, password: hash, role: 'parent', permissions: [], familyId: f._id });
    created += 1;
  }
  await audit(req, 'create', 'parent_logins', null, { created, skipped });
  res.json({ created, skipped });
}));

export default r;
