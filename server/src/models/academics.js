import mongoose from 'mongoose';
import { tenant, ObjectId } from './plugins.js';

const AttendanceSchema = new mongoose.Schema({
  date: { type: String, required: true }, // YYYY-MM-DD
  classId: { type: ObjectId, ref: 'Class', required: true }, section: { type: String, default: '' },
  records: [{
    _id: false,
    studentId: { type: ObjectId, ref: 'Student' },
    status: { type: String, enum: ['P', 'A', 'L', 'LV'] }, // present, absent, late, leave
    method: { type: String, default: 'manual' }, // manual | qr
    at: Date,
  }],
  markedBy: { type: ObjectId, ref: 'User' },
});
tenant(AttendanceSchema);
AttendanceSchema.index({ schoolId: 1, date: 1, classId: 1, section: 1 }, { unique: true });
export const Attendance = mongoose.model('Attendance', AttendanceSchema);

const StaffAttendanceSchema = new mongoose.Schema({
  date: { type: String, required: true },
  records: [{ _id: false, staffId: { type: ObjectId, ref: 'Staff' }, status: { type: String, enum: ['P', 'A', 'L', 'LV'] }, inTime: String, outTime: String }],
});
tenant(StaffAttendanceSchema);
StaffAttendanceSchema.index({ schoolId: 1, date: 1 }, { unique: true });
export const StaffAttendance = mongoose.model('StaffAttendance', StaffAttendanceSchema);

const ExamSchema = new mongoose.Schema({
  name: { type: String, required: true }, // e.g. "Mid Term 2026"
  term: String, sessionId: { type: ObjectId, ref: 'AcademicSession' },
  startDate: Date, endDate: Date,
  classes: [{
    _id: false,
    classId: { type: ObjectId, ref: 'Class' },
    subjects: [{ _id: false, name: String, maxMarks: { type: Number, default: 100 }, passMarks: Number, date: Date }],
  }],
  published: { type: Boolean, default: false },
});
tenant(ExamSchema);
export const Exam = mongoose.model('Exam', ExamSchema);

const MarkSchema = new mongoose.Schema({
  examId: { type: ObjectId, ref: 'Exam', required: true, index: true },
  studentId: { type: ObjectId, ref: 'Student', required: true, index: true },
  classId: { type: ObjectId, ref: 'Class' }, section: String,
  subject: { type: String, required: true }, obtained: Number, maxMarks: Number, absent: Boolean,
  enteredBy: { type: ObjectId, ref: 'User' },
});
tenant(MarkSchema);
MarkSchema.index({ examId: 1, studentId: 1, subject: 1 }, { unique: true });
export const Mark = mongoose.model('Mark', MarkSchema);

const RemarkSchema = new mongoose.Schema({
  examId: { type: ObjectId, ref: 'Exam' }, studentId: { type: ObjectId, ref: 'Student' },
  text: String, aiGenerated: Boolean,
});
tenant(RemarkSchema);
RemarkSchema.index({ examId: 1, studentId: 1 }, { unique: true });
export const Remark = mongoose.model('Remark', RemarkSchema);

const DiarySchema = new mongoose.Schema({
  date: { type: String, required: true }, classId: { type: ObjectId, ref: 'Class', required: true }, section: String,
  subject: String, type: { type: String, enum: ['homework', 'note', 'classwork'], default: 'homework' },
  text: { type: String, required: true }, attachments: [String],
  postedBy: { type: ObjectId, ref: 'User' },
  seenBy: [{ _id: false, familyId: { type: ObjectId, ref: 'Family' }, at: Date }],
});
tenant(DiarySchema);
export const Diary = mongoose.model('Diary', DiarySchema);

const AnnouncementSchema = new mongoose.Schema({
  title: { type: String, required: true }, body: { type: String, required: true }, bodyUrdu: String,
  audience: { type: String, enum: ['all_parents', 'class', 'staff', 'everyone'], default: 'all_parents' },
  classIds: [{ type: ObjectId, ref: 'Class' }],
  channels: { type: [String], default: ['app'] }, // app | whatsapp | sms | email
  sentAt: Date, sentCount: Number, createdBy: { type: ObjectId, ref: 'User' },
});
tenant(AnnouncementSchema);
export const Announcement = mongoose.model('Announcement', AnnouncementSchema);

const ThreadSchema = new mongoose.Schema({
  familyId: { type: ObjectId, ref: 'Family', required: true }, studentId: { type: ObjectId, ref: 'Student' },
  subject: String, assignedTo: { type: ObjectId, ref: 'User' },
  status: { type: String, enum: ['open', 'closed'], default: 'open' },
  messages: [{ from: { type: String, enum: ['parent', 'staff', 'ai'] }, userId: { type: ObjectId, ref: 'User' }, name: String, text: String, at: { type: Date, default: Date.now } }],
  lastMessageAt: Date,
});
tenant(ThreadSchema);
export const Thread = mongoose.model('Thread', ThreadSchema);
