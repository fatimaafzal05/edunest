import mongoose from 'mongoose';
import { tenant, ObjectId } from './plugins.js';
import { phoneField } from '../utils/phone.js';

const FamilySchema = new mongoose.Schema({
  guardianName: { type: String, required: true },
  cnic: { type: String, index: true },
  relation: { type: String, default: 'Father' },
  phone: phoneField, whatsapp: phoneField, email: String, address: String, occupation: String,
  familyNo: String,
  balance: { type: Number, default: 0 }, // positive = family owes school
  notes: String,
});
tenant(FamilySchema);
export const Family = mongoose.model('Family', FamilySchema);

const StudentSchema = new mongoose.Schema({
  name: { type: String, required: true },
  admissionNo: { type: String, index: true },
  rollNo: String,
  familyId: { type: ObjectId, ref: 'Family', required: true, index: true },
  classId: { type: ObjectId, ref: 'Class', index: true }, section: String,
  sessionId: { type: ObjectId, ref: 'AcademicSession' },
  gender: { type: String, enum: ['Male', 'Female', 'Other'] }, dob: Date, bForm: String,
  admissionDate: { type: Date, default: Date.now },
  monthlyFee: Number, // overrides class fee if set
  discountPercent: { type: Number, default: 0 }, discountAmount: { type: Number, default: 0 }, discountReason: String,
  status: { type: String, enum: ['active', 'withdrawn', 'alumni'], default: 'active', index: true },
  leftOn: Date, leavingReason: String, conduct: String,
  photoUrl: String, bloodGroup: String, previousSchool: String,
  qrToken: { type: String, index: true },
});
tenant(StudentSchema);
export const Student = mongoose.model('Student', StudentSchema);

const InquirySchema = new mongoose.Schema({
  studentName: { type: String, required: true }, guardianName: String, phone: phoneField, cnic: String,
  classApplied: String, dob: Date, gender: String, previousSchool: String, message: String,
  source: { type: String, default: 'website' },
  status: { type: String, enum: ['new', 'contacted', 'test_scheduled', 'admitted', 'rejected'], default: 'new' },
  studentId: { type: ObjectId, ref: 'Student' },
});
tenant(InquirySchema);
export const Inquiry = mongoose.model('Inquiry', InquirySchema);

const StaffSchema = new mongoose.Schema({
  name: { type: String, required: true }, employeeNo: String,
  designation: String,
  department: { type: String, default: 'Teaching' }, // Teaching | Admin | Support | Transport | Security
  cnic: String, phone: phoneField, email: String, address: String, gender: String, dob: Date,
  qualification: String, joinDate: Date,
  basicSalary: { type: Number, default: 0 }, allowances: { type: Number, default: 0 },
  bankAccount: String,
  documents: [{ name: String, url: String }], // CNIC scans, contracts, experience letters
  status: { type: String, enum: ['active', 'left'], default: 'active' },
  qrToken: String,
});
tenant(StaffSchema);
export const Staff = mongoose.model('Staff', StaffSchema);

const LoanSchema = new mongoose.Schema({
  staffId: { type: ObjectId, ref: 'Staff', required: true }, amount: Number, monthlyDeduction: Number,
  remaining: Number, reason: String, issuedOn: { type: Date, default: Date.now },
});
tenant(LoanSchema);
export const Loan = mongoose.model('Loan', LoanSchema);

const PayslipSchema = new mongoose.Schema({
  staffId: { type: ObjectId, ref: 'Staff', required: true },
  month: { type: String, required: true }, // YYYY-MM
  basic: Number, allowances: Number, bonus: { type: Number, default: 0 },
  absentDays: { type: Number, default: 0 },
  absentDeduction: { type: Number, default: 0 }, loanDeduction: { type: Number, default: 0 }, otherDeduction: { type: Number, default: 0 },
  net: Number, status: { type: String, enum: ['unpaid', 'paid'], default: 'unpaid' }, paidOn: Date, method: String,
});
tenant(PayslipSchema);
PayslipSchema.index({ staffId: 1, month: 1 }, { unique: true });
export const Payslip = mongoose.model('Payslip', PayslipSchema);
