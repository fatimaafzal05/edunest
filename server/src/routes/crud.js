import { Router } from 'express';
import { requirePerm } from '../middleware/auth.js';
import { asyncH, audit } from '../utils/helpers.js';

const PROTECTED = ['_id', 'schoolId', 'createdAt', 'updatedAt', '__v'];
const clean = (body) => Object.fromEntries(Object.entries(body || {}).filter(([k]) => !PROTECTED.includes(k)));

/**
 * Tenant-scoped CRUD router.
 * opts: { module, populate, sort, search: [fields], filters: [query keys], onCreate, onDelete, softDelete }
 */
export function crud(Model, opts) {
  const r = Router();
  const { module, populate, sort = { createdAt: -1 }, search = [], filters = [] } = opts;

  r.get('/', requirePerm(`${module}.view`), asyncH(async (req, res) => {
    const q = { schoolId: req.schoolId };
    for (const f of filters) if (req.query[f]) q[f] = req.query[f];
    if (req.query.q && search.length) {
      const re = new RegExp(String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      q.$or = search.map((f) => ({ [f]: re }));
    }
    const limit = Math.min(Number(req.query.limit) || 500, 2000);
    let query = Model.find(q).sort(sort).limit(limit);
    if (populate) query = query.populate(populate);
    res.json(await query.lean());
  }));

  r.get('/:id', requirePerm(`${module}.view`), asyncH(async (req, res) => {
    let query = Model.findOne({ _id: req.params.id, schoolId: req.schoolId });
    if (populate) query = query.populate(populate);
    const doc = await query.lean();
    if (!doc) return res.status(404).json({ error: 'Not found' });
    res.json(doc);
  }));

  r.post('/', requirePerm(`${module}.create`), asyncH(async (req, res) => {
    let data = { ...clean(req.body), schoolId: req.schoolId };
    if (opts.beforeCreate) data = await opts.beforeCreate(data, req);
    const doc = await Model.create(data);
    if (opts.afterCreate) await opts.afterCreate(doc, req);
    await audit(req, 'create', module, doc._id, { name: doc.name || doc.title });
    res.status(201).json(doc);
  }));

  r.put('/:id', requirePerm(`${module}.edit`), asyncH(async (req, res) => {
    const before = await Model.findOne({ _id: req.params.id, schoolId: req.schoolId }).lean();
    if (!before) return res.status(404).json({ error: 'Not found' });
    const doc = await Model.findOneAndUpdate({ _id: req.params.id, schoolId: req.schoolId }, clean(req.body), { new: true, runValidators: true });
    const changed = Object.keys(clean(req.body)).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(doc[k]));
    await audit(req, 'update', module, doc._id, { changed, before: Object.fromEntries(changed.map((k) => [k, before[k]])) });
    res.json(doc);
  }));

  r.delete('/:id', requirePerm(`${module}.delete`, `${module}.edit`), asyncH(async (req, res) => {
    const doc = await Model.findOneAndDelete({ _id: req.params.id, schoolId: req.schoolId });
    if (!doc) return res.status(404).json({ error: 'Not found' });
    await audit(req, 'delete', module, doc._id, { name: doc.name || doc.title });
    res.json({ ok: true });
  }));

  return r;
}
