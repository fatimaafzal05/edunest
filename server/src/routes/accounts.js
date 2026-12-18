import { Router } from 'express';
import { Account, Journal, Expense } from '../models/index.js';
import { requirePerm } from '../middleware/auth.js';
import { asyncH, audit, HttpError } from '../utils/helpers.js';
import { balances, profitAndLoss, post, postExpense } from '../services/ledger.js';

const r = Router();
const range = (q) => ({
  from: q.from ? new Date(q.from) : undefined,
  to: q.to ? new Date(new Date(q.to).getTime() + 86400000) : undefined,
});

r.get('/chart', requirePerm('accounts.view'), asyncH(async (req, res) => res.json(await Account.find({ schoolId: req.schoolId }).sort({ code: 1 }).lean())));

r.post('/chart', requirePerm('accounts.chart'), asyncH(async (req, res) => {
  const a = await Account.create({ schoolId: req.schoolId, code: req.body.code, name: req.body.name, type: req.body.type });
  await audit(req, 'create', 'accounts', a._id, { code: a.code, name: a.name });
  res.status(201).json(a);
}));

r.get('/journal', requirePerm('accounts.view'), asyncH(async (req, res) => {
  const { from, to } = range(req.query);
  const q = { schoolId: req.schoolId };
  if (from || to) q.date = { ...(from ? { $gte: from } : {}), ...(to ? { $lt: to } : {}) };
  if (req.query.source) q.source = req.query.source;
  res.json(await Journal.find(q).populate('lines.accountId', 'code name').sort({ date: -1, _id: -1 }).limit(1000).lean());
}));

r.post('/journal', requirePerm('accounts.journal'), asyncH(async (req, res) => {
  const j = await post(req.schoolId, { memo: req.body.memo, ref: req.body.ref, date: req.body.date, source: 'manual', lines: req.body.lines, userId: req.user._id });
  await audit(req, 'journal', 'accounts', j._id, { memo: j.memo });
  res.status(201).json(j);
}));

r.get('/trial-balance', requirePerm('accounts.view'), asyncH(async (req, res) => {
  const rows = await balances(req.schoolId, range(req.query));
  res.json({ rows, totalDebit: rows.reduce((a, r2) => a + r2.debit, 0), totalCredit: rows.reduce((a, r2) => a + r2.credit, 0) });
}));

r.get('/pnl', requirePerm('accounts.view'), asyncH(async (req, res) => res.json(await profitAndLoss(req.schoolId, range(req.query)))));

r.get('/balance-sheet', requirePerm('accounts.view'), asyncH(async (req, res) => {
  const rows = await balances(req.schoolId, { to: range(req.query).to });
  const pick = (t) => rows.filter((a) => a.type === t);
  const retained = pick('income').reduce((a, x) => a + x.balance, 0) - pick('expense').reduce((a, x) => a + x.balance, 0);
  const sum = (arr) => arr.reduce((a, x) => a + x.balance, 0);
  res.json({ assets: pick('asset'), liabilities: pick('liability'), equity: pick('equity'), retainedEarnings: retained, totalAssets: sum(pick('asset')), totalLiabilitiesEquity: sum(pick('liability')) + sum(pick('equity')) + retained });
}));

// Account ledger (general ledger for one account), e.g. daily cash book = account 1000
r.get('/ledger/:code', requirePerm('accounts.view'), asyncH(async (req, res) => {
  const acc = await Account.findOne({ schoolId: req.schoolId, code: req.params.code }).lean();
  if (!acc) throw new HttpError(404, 'Account not found');
  const { from, to } = range(req.query);
  const q = { schoolId: req.schoolId, 'lines.accountId': acc._id };
  const opening = from ? await balances(req.schoolId, { to: from }) : [];
  const openBal = opening.find((a) => String(a._id) === String(acc._id))?.balance || 0;
  if (from || to) q.date = { ...(from ? { $gte: from } : {}), ...(to ? { $lt: to } : {}) };
  const entries = await Journal.find(q).sort({ date: 1, _id: 1 }).lean();
  const debitNormal = ['asset', 'expense'].includes(acc.type);
  let run = openBal;
  const rows = entries.map((j) => {
    const l = j.lines.filter((x) => String(x.accountId) === String(acc._id)).reduce((a, x) => ({ debit: a.debit + x.debit, credit: a.credit + x.credit }), { debit: 0, credit: 0 });
    run += debitNormal ? l.debit - l.credit : l.credit - l.debit;
    return { date: j.date, memo: j.memo, ref: j.ref, source: j.source, ...l, balance: run };
  });
  res.json({ account: acc, opening: openBal, rows, closing: run });
}));

// Expenses (each one auto-posts a journal)
r.get('/expenses', requirePerm('expenses.view'), asyncH(async (req, res) => {
  const { from, to } = range(req.query);
  const q = { schoolId: req.schoolId };
  if (from || to) q.date = { ...(from ? { $gte: from } : {}), ...(to ? { $lt: to } : {}) };
  if (req.query.category) q.category = req.query.category;
  res.json(await Expense.find(q).sort({ date: -1 }).limit(2000).lean());
}));

r.post('/expenses', requirePerm('expenses.create'), asyncH(async (req, res) => {
  const e = await Expense.create({ ...req.body, schoolId: req.schoolId });
  const j = await postExpense(req.schoolId, e, req.user._id);
  e.journalId = j._id;
  await e.save();
  await audit(req, 'create', 'expenses', e._id, { category: e.category, amount: e.amount });
  res.status(201).json(e);
}));

r.delete('/expenses/:id', requirePerm('expenses.delete'), asyncH(async (req, res) => {
  const e = await Expense.findOneAndDelete({ _id: req.params.id, schoolId: req.schoolId });
  if (e?.journalId) await Journal.deleteOne({ _id: e.journalId });
  await audit(req, 'delete', 'expenses', req.params.id, { amount: e?.amount, category: e?.category });
  res.json({ ok: true });
}));

export default r;
