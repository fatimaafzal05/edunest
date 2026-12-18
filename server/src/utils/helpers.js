import crypto from 'node:crypto';
import { AuditLog } from '../models/index.js';

export const asyncH = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export const today = () => new Date().toISOString().slice(0, 10);
export const thisMonth = () => new Date().toISOString().slice(0, 7);
export const randomToken = (n = 12) => crypto.randomBytes(n).toString('hex');
export const money = (n) => `Rs ${Math.round(n || 0).toLocaleString('en-PK')}`;

export { normalizePhone } from './phone.js';

export function monthRange(month) {
  const [y, m] = month.split('-').map(Number);
  return { start: new Date(Date.UTC(y, m - 1, 1)), end: new Date(Date.UTC(y, m, 1)) };
}

export function gradeFor(percent, bands) {
  const b = bands.find((x) => percent >= x.min && percent <= x.max);
  return b ? b.grade : '-';
}

// Stable JSON (sorted keys) so the hash doesn't depend on key order after a DB round-trip.
function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}
export const auditHash = (o) => crypto.createHash('sha256').update(stable(o)).digest('hex');

// Hash-chained audit log: each entry hashes the previous one, so editing history breaks the chain.
export async function audit(req, action, module, entityId, details) {
  try {
    const last = await AuditLog.findOne({ schoolId: req.schoolId }).sort({ _id: -1 }).select('hash').lean();
    const prevHash = last?.hash || 'genesis';
    const ts = Date.now();
    const eid = entityId ? String(entityId) : undefined;
    // Round-trip through JSON so the stored details hash identically when re-read.
    const det = details === undefined ? undefined : JSON.parse(JSON.stringify(details));
    const hash = auditHash({ action, module, entityId: eid, details: det, user: String(req.user?._id), prevHash, t: ts });
    await AuditLog.create({
      schoolId: req.schoolId, userId: req.user?._id, userName: req.user?.name, action, module,
      entityId: eid, details: det, ip: req.ip, prevHash, hash, ts,
    });
  } catch (e) {
    console.error('audit failed', e.message);
  }
}

export function toCSV(rows) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
}

export function pick(obj, keys) {
  const out = {};
  for (const k of keys) if (obj[k] !== undefined) out[k] = obj[k];
  return out;
}
