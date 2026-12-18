import mongoose from 'mongoose';
import { tenant, ObjectId } from './plugins.js';

// Non-tuition funds (exam, lab, sports, annual, generator...) with class-specific rates
const FundSchema = new mongoose.Schema({
  name: { type: String, required: true },
  defaultAmount: { type: Number, default: 0 },
  classRates: [{ _id: false, classId: { type: ObjectId, ref: 'Class' }, amount: Number }],
  active: { type: Boolean, default: true },
});
tenant(FundSchema);
export const Fund = mongoose.model('Fund', FundSchema);

const ChallanSchema = new mongoose.Schema({
  challanNo: { type: String, index: true },
  consumerNo: { type: String, index: true }, // bill consumer number for bank / wallet payment
  familyId: { type: ObjectId, ref: 'Family', required: true, index: true },
  month: { type: String, required: true }, // YYYY-MM
  dueDate: Date,
  lines: [{ _id: false, studentId: { type: ObjectId, ref: 'Student' }, studentName: String, head: String, amount: Number }],
  arrears: { type: Number, default: 0 },
  discount: { type: Number, default: 0 },
  lateFee: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
  paid: { type: Number, default: 0 },
  status: { type: String, enum: ['unpaid', 'partial', 'paid', 'void'], default: 'unpaid', index: true },
});
tenant(ChallanSchema);
ChallanSchema.index({ schoolId: 1, familyId: 1, month: 1 }, { unique: true, partialFilterExpression: { status: { $in: ['unpaid', 'partial', 'paid'] } } });
export const Challan = mongoose.model('Challan', ChallanSchema);

const PaymentSchema = new mongoose.Schema({
  receiptNo: { type: String, index: true },
  familyId: { type: ObjectId, ref: 'Family', required: true, index: true },
  challanId: { type: ObjectId, ref: 'Challan' },
  amount: { type: Number, required: true },
  method: { type: String, enum: ['cash', 'bank', 'easypaisa', 'jazzcash', '1bill', 'card', 'other'], default: 'cash' },
  reference: String, proofUrl: String,
  status: { type: String, enum: ['confirmed', 'pending_review', 'rejected'], default: 'confirmed' },
  receivedBy: { type: ObjectId, ref: 'User' }, date: { type: Date, default: Date.now },
});
tenant(PaymentSchema);
export const Payment = mongoose.model('Payment', PaymentSchema);

// Double-entry accounting
const AccountSchema = new mongoose.Schema({
  code: { type: String, required: true }, name: { type: String, required: true },
  type: { type: String, enum: ['asset', 'liability', 'equity', 'income', 'expense'], required: true },
  system: Boolean,
});
tenant(AccountSchema, { campus: false });
AccountSchema.index({ schoolId: 1, code: 1 }, { unique: true });
export const Account = mongoose.model('Account', AccountSchema);

const JournalSchema = new mongoose.Schema({
  date: { type: Date, default: Date.now }, memo: String, ref: String,
  source: { type: String, default: 'manual' }, // fee | payroll | expense | manual
  lines: [{ _id: false, accountId: { type: ObjectId, ref: 'Account', required: true }, debit: { type: Number, default: 0 }, credit: { type: Number, default: 0 } }],
  createdBy: { type: ObjectId, ref: 'User' },
});
tenant(JournalSchema);
JournalSchema.pre('validate', function check(next) {
  const d = this.lines.reduce((s, l) => s + (l.debit || 0), 0);
  const c = this.lines.reduce((s, l) => s + (l.credit || 0), 0);
  if (this.lines.length < 2 || Math.abs(d - c) > 0.001) return next(new Error(`Journal not balanced: debit ${d} vs credit ${c}`));
  next();
});
export const Journal = mongoose.model('Journal', JournalSchema);

const ExpenseSchema = new mongoose.Schema({
  date: { type: Date, default: Date.now },
  category: { type: String, required: true }, // Utilities, Rent, Maintenance, Stationery...
  description: String, amount: { type: Number, required: true },
  paidFrom: { type: String, enum: ['cash', 'bank'], default: 'cash' },
  vendor: String, billUrl: String, journalId: { type: ObjectId, ref: 'Journal' },
});
tenant(ExpenseSchema);
export const Expense = mongoose.model('Expense', ExpenseSchema);
