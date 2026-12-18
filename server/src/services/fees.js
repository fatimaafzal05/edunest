import mongoose from 'mongoose';
import { Challan, Payment, Family, Student, Class, Fund, School } from '../models/index.js';
import { postChallan, postPayment, post } from './ledger.js';
import { notify } from './whatsapp.js';
import { money } from '../utils/helpers.js';

const Counter = mongoose.models.Counter || mongoose.model('Counter', new mongoose.Schema({ _id: String, seq: Number }));

export async function nextNo(schoolId, kind, prefix) {
  const c = await Counter.findByIdAndUpdate(`${schoolId}:${kind}`, { $inc: { seq: 1 } }, { upsert: true, new: true });
  return `${prefix}-${String(c.seq).padStart(6, '0')}`;
}

const outstanding = (c) => Math.max(0, c.total - c.paid);

export async function familyOutstanding(schoolId, familyId) {
  const open = await Challan.find({ schoolId, familyId, status: { $in: ['unpaid', 'partial'] } }).sort({ month: 1 }).lean();
  return { challans: open, total: open.reduce((s, c) => s + outstanding(c), 0) };
}

async function refreshFamilyBalance(schoolId, familyId) {
  const { total } = await familyOutstanding(schoolId, familyId);
  await Family.updateOne({ _id: familyId }, { balance: total });
  return total;
}

/**
 * Generate one challan per family for a month: tuition per active child (after per-child discount)
 * plus any selected funds at their class rate. Existing challans for that month are skipped.
 */
export async function generateChallans(schoolId, { month, dueDate, fundIds = [], familyIds, classId, userId }) {
  const school = await School.findById(schoolId).lean();
  const studentFilter = { schoolId, status: 'active' };
  if (familyIds?.length) studentFilter.familyId = { $in: familyIds };
  if (classId) studentFilter.classId = classId;
  const students = await Student.find(studentFilter).lean();
  const classes = new Map((await Class.find({ schoolId }).lean()).map((c) => [String(c._id), c]));
  const funds = fundIds.length ? await Fund.find({ schoolId, _id: { $in: fundIds } }).lean() : [];

  const byFamily = new Map();
  for (const s of students) {
    const k = String(s.familyId);
    if (!byFamily.has(k)) byFamily.set(k, []);
    byFamily.get(k).push(s);
  }

  const due = dueDate ? new Date(dueDate) : new Date(`${month}-${String(school?.settings?.feeDueDay || 10).padStart(2, '0')}T00:00:00Z`);
  let created = 0; let skipped = 0;
  for (const [familyId, kids] of byFamily) {
    const exists = await Challan.exists({ schoolId, familyId, month, status: { $ne: 'void' } });
    if (exists) { skipped += 1; continue; }
    const lines = []; let discount = 0;
    for (const s of kids) {
      const cls = classes.get(String(s.classId));
      const fee = s.monthlyFee ?? cls?.monthlyFee ?? 0;
      lines.push({ studentId: s._id, studentName: s.name, head: 'Tuition Fee', amount: fee });
      discount += Math.round((fee * (s.discountPercent || 0)) / 100) + (s.discountAmount || 0);
      for (const f of funds) {
        const rate = f.classRates?.find((r) => String(r.classId) === String(s.classId))?.amount ?? f.defaultAmount;
        if (rate) lines.push({ studentId: s._id, studentName: s.name, head: f.name, amount: rate });
      }
    }
    const gross = lines.reduce((a, l) => a + l.amount, 0);
    discount = Math.min(discount, gross);
    const { total: arrears } = await familyOutstanding(schoolId, familyId);
    const challanNo = await nextNo(schoolId, 'challan', 'CH');
    const challan = await Challan.create({
      schoolId, campusId: kids[0].campusId, familyId, month, dueDate: due, lines, discount, arrears,
      total: gross - discount, challanNo,
      consumerNo: `${String(schoolId).slice(-4)}${challanNo.replace(/\D/g, '')}`,
      status: gross - discount === 0 ? 'paid' : 'unpaid',
    });
    if (challan.total > 0) await postChallan(schoolId, challan, userId);
    await refreshFamilyBalance(schoolId, familyId);
    created += 1;
  }
  return { created, skipped, families: byFamily.size };
}

/** Apply late fee to overdue unpaid challans (run daily). */
export async function applyLateFees(schoolId) {
  const school = await School.findById(schoolId).lean();
  const fee = school?.settings?.lateFee || 0;
  if (!fee) return 0;
  const overdue = await Challan.find({ schoolId, status: { $in: ['unpaid', 'partial'] }, dueDate: { $lt: new Date() }, lateFee: 0 });
  for (const c of overdue) {
    c.lateFee = fee; c.total += fee;
    if (c.status === 'paid') c.status = 'partial';
    await c.save();
    await post(schoolId, { memo: `Late fee on ${c.challanNo}`, ref: c.challanNo, source: 'fee', lines: [{ code: '1100', debit: fee }, { code: '4030', credit: fee }] });
    await refreshFamilyBalance(schoolId, c.familyId);
  }
  return overdue.length;
}

/**
 * Collect a payment for a family. Allocates oldest challan first (sibling ledger),
 * posts to the ledger, sends a WhatsApp receipt.
 */
export async function collectPayment(schoolId, { familyId, amount, method = 'cash', reference, proofUrl, userId, status = 'confirmed', sendReceipt = true }) {
  amount = Number(amount);
  if (!amount || amount <= 0) throw new Error('Amount must be positive');
  const family = await Family.findOne({ _id: familyId, schoolId });
  if (!family) throw new Error('Family not found');
  const receiptNo = await nextNo(schoolId, 'receipt', 'RC');
  const payment = await Payment.create({ schoolId, campusId: family.campusId, familyId, amount, method, reference, proofUrl, status, receiptNo, receivedBy: userId });
  if (status !== 'confirmed') return { payment, family };
  return applyPayment(schoolId, payment, family, userId, sendReceipt);
}

export async function applyPayment(schoolId, payment, family, userId, sendReceipt = true) {
  let left = payment.amount;
  const open = await Challan.find({ schoolId, familyId: family._id, status: { $in: ['unpaid', 'partial'] } }).sort({ month: 1 });
  for (const c of open) {
    if (left <= 0) break;
    const take = Math.min(left, outstanding(c));
    c.paid += take; left -= take;
    c.status = c.paid >= c.total ? 'paid' : 'partial';
    await c.save();
    if (!payment.challanId) payment.challanId = c._id;
  }
  await payment.save();
  await postPayment(schoolId, payment, userId);
  const balance = await refreshFamilyBalance(schoolId, family._id);
  if (sendReceipt && (family.whatsapp || family.phone)) {
    await notify(schoolId, {
      to: family.whatsapp || family.phone, kind: 'receipt', meta: { paymentId: payment._id },
      body: `Fee received: ${money(payment.amount)} (receipt ${payment.receiptNo}). Remaining balance: ${money(balance)}. Thank you!\nفیس وصول ہو گئی: ${money(payment.amount)}`,
    });
  }
  return { payment, balance, advance: left };
}

export async function defaulters(schoolId, { minAmount = 1, classId } = {}) {
  const rows = await Challan.aggregate([
    { $match: { schoolId: new mongoose.Types.ObjectId(String(schoolId)), status: { $in: ['unpaid', 'partial'] }, dueDate: { $lt: new Date() } } },
    { $group: { _id: '$familyId', due: { $sum: { $subtract: ['$total', '$paid'] } }, months: { $addToSet: '$month' }, oldest: { $min: '$dueDate' } } },
    { $match: { due: { $gte: minAmount } } },
    { $sort: { due: -1 } },
  ]);
  const fams = await Family.find({ _id: { $in: rows.map((r) => r._id) } }).lean();
  const kids = await Student.find({ familyId: { $in: rows.map((r) => r._id) }, status: 'active', ...(classId ? { classId } : {}) }).populate('classId', 'name').lean();
  const fmap = new Map(fams.map((f) => [String(f._id), f]));
  return rows
    .map((r) => {
      const children = kids.filter((k) => String(k.familyId) === String(r._id));
      const daysOverdue = Math.floor((Date.now() - new Date(r.oldest)) / 86400000);
      return {
        familyId: r._id, family: fmap.get(String(r._id)), due: r.due, months: r.months.sort(), daysOverdue,
        children: children.map((k) => ({ _id: k._id, name: k.name, class: k.classId?.name, section: k.section })),
        risk: riskScore({ due: r.due, months: r.months.length, daysOverdue }),
      };
    })
    .filter((r) => !classId || r.children.length);
}

// Simple, explainable risk score 0-100 used to prioritise follow-ups.
export function riskScore({ due, months, daysOverdue }) {
  const s = Math.min(40, months * 12) + Math.min(35, daysOverdue / 3) + Math.min(25, due / 2000);
  return Math.round(s);
}
