import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requirePerm } from '../middleware/auth.js';
import { asyncH, audit, HttpError } from '../utils/helpers.js';
import { ask, resetConversation, aiEnabled, AiConversation } from '../services/ai/assistant.js';
import { reportCardRemarks, draftCircular, weeklySummary } from '../services/ai/features.js';

const r = Router();
const aiLimiter = rateLimit({ windowMs: 60 * 1000, limit: 20, keyGenerator: (req) => String(req.user?._id || req.ip) });

// Who may chat: owners (ai.owner) see the whole school; parents see only their family.
function contextFor(req) {
  if (req.user.role === 'parent') return { schoolId: req.schoolId, role: 'parent', familyId: req.user.familyId, userName: req.user.name, key: `user:${req.user._id}` };
  if (req.user.permissions.includes('*') || req.user.permissions.includes('ai.owner')) return { schoolId: req.schoolId, role: 'owner', userName: req.user.name, key: `user:${req.user._id}` };
  throw new HttpError(403, 'The AI assistant is available to the owner and parents');
}

r.get('/status', (req, res) => res.json({ enabled: aiEnabled() }));

r.post('/chat', aiLimiter, asyncH(async (req, res) => {
  const ctx = contextFor(req);
  const q = String(req.body.message || '').trim().slice(0, 2000);
  if (!q) throw new HttpError(400, 'Message is empty');
  res.json(await ask(ctx, q, { channel: 'web' }));
}));

r.get('/history', asyncH(async (req, res) => {
  const ctx = contextFor(req);
  const c = await AiConversation.findOne({ schoolId: req.schoolId, key: ctx.key }).lean();
  res.json(c?.turns || []);
}));

r.delete('/history', asyncH(async (req, res) => {
  const ctx = contextFor(req);
  await resetConversation(req.schoolId, ctx.key);
  res.json({ ok: true });
}));

// Report-card remarks for a class (admin / exam staff)
r.post('/remarks', requirePerm('exams.publish', 'ai.tools'), aiLimiter, asyncH(async (req, res) => {
  if (!aiEnabled()) throw new HttpError(503, 'AI not configured');
  const out = await reportCardRemarks(req.schoolId, req.body);
  await audit(req, 'ai_remarks', 'exams', req.body.examId, { count: out.count });
  res.json(out);
}));

r.post('/draft-circular', requirePerm('announcements.create'), aiLimiter, asyncH(async (req, res) => {
  if (!aiEnabled()) throw new HttpError(503, 'AI not configured');
  res.json(await draftCircular(req.schoolId, req.body));
}));

r.post('/weekly-summary', requirePerm('ai.owner'), aiLimiter, asyncH(async (req, res) => {
  if (!aiEnabled()) throw new HttpError(503, 'AI not configured');
  res.json(await weeklySummary(req.schoolId));
}));

export default r;
