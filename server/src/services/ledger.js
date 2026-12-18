import { Account, Journal } from '../models/index.js';

// Default chart of accounts created for every new school.
export const DEFAULT_ACCOUNTS = [
  { code: '1000', name: 'Cash in Hand', type: 'asset' },
  { code: '1010', name: 'Bank Account', type: 'asset' },
  { code: '1100', name: 'Fee Receivable', type: 'asset' },
  { code: '1200', name: 'Staff Loans', type: 'asset' },
  { code: '2000', name: 'Salaries Payable', type: 'liability' },
  { code: '2100', name: 'Advance Fee', type: 'liability' },
  { code: '3000', name: 'Owner Capital', type: 'equity' },
  { code: '4000', name: 'Tuition Fee Income', type: 'income' },
  { code: '4010', name: 'Admission Fee Income', type: 'income' },
  { code: '4020', name: 'Funds Income', type: 'income' },
  { code: '4030', name: 'Late Fee Income', type: 'income' },
  { code: '5000', name: 'Salaries Expense', type: 'expense' },
  { code: '5100', name: 'Utilities', type: 'expense' },
  { code: '5200', name: 'Rent', type: 'expense' },
  { code: '5300', name: 'Maintenance', type: 'expense' },
  { code: '5400', name: 'Stationery & Printing', type: 'expense' },
  { code: '5500', name: 'Fee Discounts', type: 'expense' },
  { code: '5900', name: 'Other Expenses', type: 'expense' },
];

const CATEGORY_TO_CODE = { Utilities: '5100', Rent: '5200', Maintenance: '5300', Stationery: '5400', Salaries: '5000' };

export async function ensureAccounts(schoolId) {
  for (const a of DEFAULT_ACCOUNTS) {
    await Account.updateOne({ schoolId, code: a.code }, { $setOnInsert: { ...a, schoolId, system: true } }, { upsert: true });
  }
}

async function acc(schoolId, code) {
  const a = await Account.findOne({ schoolId, code });
  if (!a) throw new Error(`Account ${code} missing`);
  return a._id;
}

export async function post(schoolId, { memo, ref, source, date, lines, userId, campusId }) {
  const resolved = [];
  for (const l of lines) {
    if (!l.debit && !l.credit) continue;
    resolved.push({ accountId: l.accountId || (await acc(schoolId, l.code)), debit: l.debit || 0, credit: l.credit || 0 });
  }
  return Journal.create({ schoolId, campusId, memo, ref, source, date: date || new Date(), lines: resolved, createdBy: userId });
}

// Challan raised: Dr Fee Receivable / Cr income heads (discount as expense)
export function postChallan(schoolId, challan, userId) {
  const byHead = {};
  for (const l of challan.lines) {
    const code = /admission/i.test(l.head) ? '4010' : /tuition|monthly/i.test(l.head) ? '4000' : '4020';
    byHead[code] = (byHead[code] || 0) + l.amount;
  }
  const gross = Object.values(byHead).reduce((a, b) => a + b, 0) + (challan.lateFee || 0);
  const lines = [{ code: '1100', debit: gross - (challan.discount || 0) }];
  if (challan.discount) lines.push({ code: '5500', debit: challan.discount });
  for (const [code, amt] of Object.entries(byHead)) lines.push({ code, credit: amt });
  if (challan.lateFee) lines.push({ code: '4030', credit: challan.lateFee });
  return post(schoolId, { memo: `Fee challan ${challan.challanNo} (${challan.month})`, ref: challan.challanNo, source: 'fee', lines, userId });
}

// Payment received: Dr Cash/Bank / Cr Fee Receivable
export function postPayment(schoolId, payment, userId) {
  const cashCode = payment.method === 'cash' ? '1000' : '1010';
  return post(schoolId, {
    memo: `Fee received, receipt ${payment.receiptNo}`, ref: payment.receiptNo, source: 'fee', userId,
    lines: [{ code: cashCode, debit: payment.amount }, { code: '1100', credit: payment.amount }],
  });
}

export function postExpense(schoolId, expense, userId) {
  const code = CATEGORY_TO_CODE[expense.category] || '5900';
  return post(schoolId, {
    memo: `${expense.category}: ${expense.description || ''}`, source: 'expense', date: expense.date, userId,
    lines: [{ code, debit: expense.amount }, { code: expense.paidFrom === 'bank' ? '1010' : '1000', credit: expense.amount }],
  });
}

export function postSalaryPaid(schoolId, slip, method, userId) {
  const lines = [{ code: '5000', debit: slip.net + (slip.loanDeduction || 0) }, { code: method === 'bank' ? '1010' : '1000', credit: slip.net }];
  if (slip.loanDeduction) lines.push({ code: '1200', credit: slip.loanDeduction });
  return post(schoolId, { memo: `Salary ${slip.month}`, source: 'payroll', userId, lines });
}

// Balances per account between dates (inclusive start, exclusive end).
export async function balances(schoolId, { from, to } = {}) {
  const match = { schoolId };
  if (from || to) match.date = { ...(from ? { $gte: from } : {}), ...(to ? { $lt: to } : {}) };
  const rows = await Journal.aggregate([
    { $match: match }, { $unwind: '$lines' },
    { $group: { _id: '$lines.accountId', debit: { $sum: '$lines.debit' }, credit: { $sum: '$lines.credit' } } },
  ]);
  const accounts = await Account.find({ schoolId }).sort({ code: 1 }).lean();
  const map = new Map(rows.map((r) => [String(r._id), r]));
  return accounts.map((a) => {
    const r = map.get(String(a._id)) || { debit: 0, credit: 0 };
    const natural = ['asset', 'expense'].includes(a.type) ? r.debit - r.credit : r.credit - r.debit;
    return { ...a, debit: r.debit, credit: r.credit, balance: natural };
  });
}

export async function profitAndLoss(schoolId, range) {
  const b = await balances(schoolId, range);
  const income = b.filter((a) => a.type === 'income');
  const expense = b.filter((a) => a.type === 'expense');
  const totalIncome = income.reduce((s, a) => s + a.balance, 0);
  const totalExpense = expense.reduce((s, a) => s + a.balance, 0);
  return { income, expense, totalIncome, totalExpense, net: totalIncome - totalExpense };
}
