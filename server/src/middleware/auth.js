import jwt from 'jsonwebtoken';
import { User } from '../models/index.js';
import { can } from '../config/permissions.js';

export function signToken(user) {
  return jwt.sign(
    { sub: user._id.toString(), sid: user.schoolId.toString(), v: user.tokenVersion || 0 },
    process.env.JWT_SECRET,
    { expiresIn: '7d' },
  );
}

// Verifies the JWT and loads the user. Bumping user.tokenVersion invalidates every issued token.
export async function auth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Not signed in' });
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(payload.sub).lean();
    if (!user || !user.active || (user.tokenVersion || 0) !== payload.v) {
      return res.status(401).json({ error: 'Session expired, please sign in again' });
    }
    req.user = user;
    req.schoolId = user.schoolId;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid session' });
  }
}

export const requirePerm = (...perms) => (req, res, next) => {
  if (perms.some((p) => can(req.user, p))) return next();
  res.status(403).json({ error: `Missing permission: ${perms.join(' or ')}` });
};

export const requireRole = (...roles) => (req, res, next) => {
  if (roles.includes(req.user.role)) return next();
  res.status(403).json({ error: 'Not allowed for your role' });
};

// For machine-to-machine calls from n8n, Chatwoot and WAHA.
export function integrationAuth(req, res, next) {
  const key = req.headers['x-integration-key'] || req.query.key;
  if (!process.env.INTEGRATION_API_KEY || key !== process.env.INTEGRATION_API_KEY) {
    return res.status(401).json({ error: 'Invalid integration key' });
  }
  next();
}

// Mongo filter for the signed-in user's school, plus teacher section restriction if any.
export function scope(req, extra = {}) {
  return { schoolId: req.schoolId, ...extra };
}

export function sectionFilter(user) {
  if (user.role !== 'teacher' || !user.sectionScopes?.length) return null;
  return { $or: user.sectionScopes.map((s) => ({ classId: s.classId, ...(s.section ? { section: s.section } : {}) })) };
}

export function teacherAllowed(user, classId, section) {
  if (user.role !== 'teacher' || !user.sectionScopes?.length) return true;
  return user.sectionScopes.some((s) => String(s.classId) === String(classId) && (!s.section || s.section === section));
}
