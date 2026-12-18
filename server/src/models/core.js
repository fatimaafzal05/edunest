import mongoose from 'mongoose';
import { tenant, ObjectId } from './plugins.js';
import { phoneField } from '../utils/phone.js';

const gradeBand = new mongoose.Schema({ grade: String, min: Number, max: Number, remark: String }, { _id: false });

const SchoolSchema = new mongoose.Schema({
  name: { type: String, required: true },
  slug: { type: String, unique: true },
  phone: String, email: String, address: String, city: String, logoUrl: String,
  ownerPhone: phoneField, // WhatsApp number for owner AI + weekly summary
  currency: { type: String, default: 'PKR' },
  plan: { type: String, enum: ['custom', 'pro', 'elite'], default: 'elite' },
  settings: {
    passingPercent: { type: Number, default: 33 },
    gradeBands: {
      type: [gradeBand],
      default: [
        { grade: 'A+', min: 90, max: 100, remark: 'Outstanding' },
        { grade: 'A', min: 80, max: 89.99, remark: 'Excellent' },
        { grade: 'B', min: 70, max: 79.99, remark: 'Very good' },
        { grade: 'C', min: 60, max: 69.99, remark: 'Good' },
        { grade: 'D', min: 50, max: 59.99, remark: 'Fair' },
        { grade: 'E', min: 33, max: 49.99, remark: 'Needs improvement' },
        { grade: 'F', min: 0, max: 32.99, remark: 'Fail' },
      ],
    },
    lateFee: { type: Number, default: 0 },
    feeDueDay: { type: Number, default: 10 },
    absenceAlerts: { type: Boolean, default: true },
    parentAI: { type: Boolean, default: true },
  },
}, { timestamps: true });
export const School = mongoose.model('School', SchoolSchema);

const CampusSchema = new mongoose.Schema({ name: { type: String, required: true }, address: String, phone: String });
tenant(CampusSchema, { campus: false });
export const Campus = mongoose.model('Campus', CampusSchema);

const RoleSchema = new mongoose.Schema({ name: { type: String, required: true }, permissions: [String], builtIn: Boolean });
tenant(RoleSchema, { campus: false });
export const Role = mongoose.model('Role', RoleSchema);

const UserSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, lowercase: true, trim: true },
  phone: phoneField,
  cnic: String, // parents log in with guardian CNIC
  password: { type: String, required: true, select: false },
  role: { type: String, required: true }, // owner | principal | accountant | clerk | teacher | parent | custom
  roleId: { type: ObjectId, ref: 'Role' },
  permissions: [String],
  campusIds: [{ type: ObjectId, ref: 'Campus' }],
  sectionScopes: [{ _id: false, classId: { type: ObjectId, ref: 'Class' }, section: String }], // teacher restriction
  familyId: { type: ObjectId, ref: 'Family' },
  staffId: { type: ObjectId, ref: 'Staff' },
  active: { type: Boolean, default: true },
  tokenVersion: { type: Number, default: 0 }, // bump = sign out everywhere
  lastLoginAt: Date,
});
tenant(UserSchema, { campus: false });
UserSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } });
UserSchema.index({ cnic: 1 });
export const User = mongoose.model('User', UserSchema);

const AcademicSessionSchema = new mongoose.Schema({ name: { type: String, required: true }, startDate: Date, endDate: Date, current: Boolean });
tenant(AcademicSessionSchema, { campus: false });
export const AcademicSession = mongoose.model('AcademicSession', AcademicSessionSchema);

const ClassSchema = new mongoose.Schema({
  name: { type: String, required: true },
  level: { type: String, enum: ['Montessori', 'Primary', 'Middle', 'Matric', 'O Level', 'A Level', 'Other'], default: 'Primary' },
  order: { type: Number, default: 0 },
  sections: [{ name: String, teacherId: { type: ObjectId, ref: 'Staff' }, room: String }],
  subjects: [{ name: String, teacherId: { type: ObjectId, ref: 'Staff' } }],
  monthlyFee: { type: Number, default: 0 },
  admissionFee: { type: Number, default: 0 },
});
tenant(ClassSchema);
export const Class = mongoose.model('Class', ClassSchema);

const TimetableSchema = new mongoose.Schema({
  classId: { type: ObjectId, ref: 'Class' }, section: String,
  slots: [{ day: String, period: Number, start: String, end: String, subject: String, teacherId: { type: ObjectId, ref: 'Staff' } }],
});
tenant(TimetableSchema);
export const Timetable = mongoose.model('Timetable', TimetableSchema);

const AuditLogSchema = new mongoose.Schema({
  userId: { type: ObjectId, ref: 'User' }, userName: String, action: String, module: String,
  entityId: String, details: mongoose.Schema.Types.Mixed, ip: String,
  prevHash: String, hash: String, ts: Number, // hash chain makes edits detectable
});
tenant(AuditLogSchema, { campus: false });
export const AuditLog = mongoose.model('AuditLog', AuditLogSchema);

const TaskSchema = new mongoose.Schema({
  title: { type: String, required: true }, description: String,
  assignedTo: { type: ObjectId, ref: 'User' }, createdBy: { type: ObjectId, ref: 'User' },
  dueDate: Date, priority: { type: String, enum: ['low', 'normal', 'high'], default: 'normal' },
  status: { type: String, enum: ['open', 'in_progress', 'done'], default: 'open' }, completedAt: Date,
});
tenant(TaskSchema);
export const Task = mongoose.model('Task', TaskSchema);

const OutboxSchema = new mongoose.Schema({
  channel: { type: String, enum: ['whatsapp', 'sms', 'email', 'push'], default: 'whatsapp' },
  to: String, body: String,
  kind: String, // absence | fee_reminder | receipt | result | diary | circular | summary | ai_reply
  meta: mongoose.Schema.Types.Mixed,
  status: { type: String, enum: ['queued', 'sent', 'failed', 'logged'], default: 'queued' }, error: String, sentAt: Date,
});
tenant(OutboxSchema, { campus: false });
export const Outbox = mongoose.model('Outbox', OutboxSchema);
