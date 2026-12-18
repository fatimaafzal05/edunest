import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { User, School, Role, Campus, AcademicSession } from '../models/index.js';
import { auth, signToken } from '../middleware/auth.js';
import { ROLE_TEMPLATES } from '../config/permissions.js';
import { ensureAccounts } from '../services/ledger.js';
import { asyncH, audit, normalizePhone } from '../utils/helpers.js';

const r = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

const publicUser = (u, school) => ({
  _id: u._id, name: u.name, email: u.email, role: u.role, permissions: u.permissions,
  familyId: u.familyId, staffId: u.staffId, campusIds: u.campusIds, sectionScopes: u.sectionScopes,
  school: school && { _id: school._id, name: school.name, plan: school.plan, city: school.city, settings: school.settings },
});

export async function setupSchool({ schoolName, city, phone, ownerName, email, password }) {
  const slug = `${schoolName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
  const school = await School.create({ name: schoolName, slug, city, phone, ownerPhone: phone });
  const campus = await Campus.create({ schoolId: school._id, name: 'Main Campus', phone });
  for (const [name, permissions] of Object.entries(ROLE_TEMPLATES)) {
    await Role.create({ schoolId: school._id, name, permissions, builtIn: true });
  }
  const y = new Date().getFullYear();
  await AcademicSession.create({ schoolId: school._id, name: `${y}-${y + 1}`, startDate: new Date(`${y}-04-01`), endDate: new Date(`${y + 1}-03-31`), current: true });
  await ensureAccounts(school._id);
  const user = await User.create({
    schoolId: school._id, name: ownerName, email, phone, password: await bcrypt.hash(password, 10),
    role: 'owner', permissions: ['*'], campusIds: [campus._id],
  });
  return { school, user, campus };
}

// New school sign-up (owner account).
r.post('/register', limiter, asyncH(async (req, res) => {
  const { schoolName, ownerName, email, password } = req.body;
  if (!schoolName || !ownerName || !email || !password || password.length < 8) {
    return res.status(400).json({ error: 'School name, your name, email and a password of 8+ characters are required' });
  }
  if (await User.exists({ email: email.toLowerCase() })) return res.status(409).json({ error: 'Email already registered' });
  const { school, user } = await setupSchool(req.body);
  res.status(201).json({ token: signToken(user), user: publicUser(user, school) });
}));

// Staff log in with email; parents log in with guardian CNIC (or phone).
r.post('/login', limiter, asyncH(async (req, res) => {
  const { login, password } = req.body;
  if (!login || !password) return res.status(400).json({ error: 'Login and password required' });
  const id = String(login).trim();
  const digits = id.replace(/\D/g, '');
  const user = await User.findOne({
    $or: [{ email: id.toLowerCase() }, ...(digits.length >= 10 ? [{ cnic: digits }, { phone: normalizePhone(digits) }] : [])],
  }).select('+password');
  if (!user || !user.active || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).json({ error: 'Wrong login or password' });
  }
  user.lastLoginAt = new Date();
  await user.save();
  const school = await School.findById(user.schoolId).lean();
  req.user = user; req.schoolId = user.schoolId;
  await audit(req, 'login', 'auth', user._id, { role: user.role });
  res.json({ token: signToken(user), user: publicUser(user, school) });
}));

r.get('/me', auth, asyncH(async (req, res) => {
  const school = await School.findById(req.schoolId).lean();
  res.json(publicUser(req.user, school));
}));

// "Sign out everywhere": invalidates every token issued to this user.
r.post('/logout-all', auth, asyncH(async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } });
  await audit(req, 'logout_all', 'auth', req.user._id);
  res.json({ ok: true });
}));

r.post('/change-password', auth, asyncH(async (req, res) => {
  const { current, next } = req.body;
  const user = await User.findById(req.user._id).select('+password');
  if (!(await bcrypt.compare(current || '', user.password))) return res.status(400).json({ error: 'Current password is wrong' });
  if (!next || next.length < 8) return res.status(400).json({ error: 'New password must be 8+ characters' });
  user.password = await bcrypt.hash(next, 10);
  user.tokenVersion += 1;
  await user.save();
  res.json({ token: signToken(user) });
}));

export default r;
