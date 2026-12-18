// Demo data: one school with classes, families, students, staff, 3 months of fees,
// attendance, an exam with marks, payroll, expenses, diary and announcements.
// Usage: npm run seed   (wipes the database named in MONGO_URI)
import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { connectDB } from './config/db.js';
import { setupSchool } from './routes/auth.js';
import {
  Class, Family, Student, Staff, User, Role, Attendance, StaffAttendance, Exam, Mark, Diary, Announcement,
  Task, Inquiry, Fund, Expense, Payslip, Challan, Payment,
} from './models/index.js';
import { generateChallans, collectPayment, nextNo } from './services/fees.js';
import { postExpense, postSalaryPaid } from './services/ledger.js';
import { randomToken } from './utils/helpers.js';

let seed = 42;
const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const pickOne = (a) => a[Math.floor(rand() * a.length)];
const DEMO_PASSWORD = 'demo12345';

const MALE = ['Ahmed', 'Ali', 'Hamza', 'Usman', 'Bilal', 'Hassan', 'Zain', 'Saad', 'Taha', 'Rayyan', 'Abdullah', 'Ibrahim', 'Musa', 'Haris', 'Arham', 'Shayan'];
const FEMALE = ['Ayesha', 'Fatima', 'Zainab', 'Maryam', 'Hira', 'Iqra', 'Sana', 'Anaya', 'Hoorain', 'Eman', 'Alishba', 'Mahnoor', 'Areeba', 'Khadija'];
const SURNAMES = ['Khan', 'Malik', 'Butt', 'Chaudhry', 'Sheikh', 'Qureshi', 'Rana', 'Awan', 'Javed', 'Siddiqui', 'Mirza', 'Raza', 'Iqbal', 'Hussain'];
const FATHERS = ['Imran', 'Tariq', 'Kashif', 'Naveed', 'Asif', 'Shahid', 'Faisal', 'Khalid', 'Rizwan', 'Zahid', 'Amjad', 'Waseem', 'Sajid', 'Adnan'];

const isoDay = (d) => d.toISOString().slice(0, 10);
const monthsBack = (n) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - n); return d.toISOString().slice(0, 7); };

await connectDB(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/edunest');
await mongoose.connection.dropDatabase();
await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));

const { school, user: owner } = await setupSchool({
  schoolName: 'Crescent Grammar School', city: 'Faisalabad', phone: '03001234567',
  ownerName: 'Demo Owner', email: 'owner@demo.school', password: DEMO_PASSWORD,
});
const S = school._id;
const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
const roles = Object.fromEntries((await Role.find({ schoolId: S }).lean()).map((r) => [r.name, r]));

// Staff
const staffSpec = [
  ['Nadia Perveen', 'Principal', 'Admin', 85000], ['Farhan Ali', 'Accountant', 'Admin', 55000], ['Sadia Noreen', 'Teacher', 'Teaching', 38000],
  ['Uzma Batool', 'Teacher', 'Teaching', 36000], ['Kamran Shah', 'Teacher', 'Teaching', 42000], ['Rabia Anwar', 'Teacher', 'Teaching', 35000],
  ['Shazia Akram', 'Teacher', 'Teaching', 34000], ['Waqas Ahmed', 'Teacher', 'Teaching', 40000], ['Saima Yousaf', 'Montessori Directress', 'Teaching', 32000],
  ['Muhammad Akbar', 'Front Desk Clerk', 'Admin', 28000], ['Ghulam Rasool', 'Security Guard', 'Security', 25000], ['Nazir Ahmed', 'Driver', 'Transport', 27000],
];
const staff = [];
for (const [name, designation, department, salary] of staffSpec) {
  staff.push(await Staff.create({
    schoolId: S, name, designation, department, basicSalary: salary, allowances: Math.round(salary * 0.1),
    phone: `0301${String(1000000 + staff.length * 7919).slice(-7)}`, cnic: `35202${String(10000000 + staff.length * 104729).slice(-8)}`,
    joinDate: new Date(2021, staff.length % 12, 1), employeeNo: await nextNo(S, 'employee', 'EMP'), qrToken: randomToken(8),
  }));
}

// Classes
const classSpec = [['Playgroup', 'Montessori', 3500], ['Nursery', 'Montessori', 3500], ['Prep', 'Montessori', 3800], ['Class 1', 'Primary', 4000], ['Class 2', 'Primary', 4000],
  ['Class 3', 'Primary', 4200], ['Class 4', 'Primary', 4200], ['Class 5', 'Primary', 4500], ['Class 6', 'Middle', 5000], ['Class 7', 'Middle', 5000], ['Class 8', 'Middle', 5500],
  ['Class 9', 'Matric', 6000], ['Class 10', 'Matric', 6500]];
const teachers = staff.filter((s) => s.department === 'Teaching');
const classes = [];
for (const [i, [name, level, fee]] of classSpec.entries()) {
  const senior = i >= 3;
  const subjects = level === 'Montessori' ? ['English', 'Urdu', 'Maths', 'General Knowledge'] : level === 'Matric' ? ['English', 'Urdu', 'Maths', 'Physics', 'Chemistry', 'Biology', 'Islamiat'] : ['English', 'Urdu', 'Maths', 'Science', 'Social Studies', 'Islamiat'];
  classes.push(await Class.create({
    schoolId: S, name, level, order: i, monthlyFee: fee, admissionFee: fee * 2,
    sections: (senior && i < 9 ? ['A', 'B'] : ['A']).map((sec, j) => ({ name: sec, teacherId: teachers[(i + j) % teachers.length]._id })),
    subjects: subjects.map((sub, j) => ({ name: sub, teacherId: teachers[(i + j) % teachers.length]._id })),
  }));
}

// Staff logins
await User.create([
  { schoolId: S, name: 'Nadia Perveen', email: 'principal@demo.school', password: hash, role: 'principal', roleId: roles.principal._id, permissions: roles.principal.permissions, staffId: staff[0]._id },
  { schoolId: S, name: 'Farhan Ali', email: 'accounts@demo.school', password: hash, role: 'accountant', roleId: roles.accountant._id, permissions: roles.accountant.permissions, staffId: staff[1]._id },
  { schoolId: S, name: 'Sadia Noreen', email: 'teacher@demo.school', password: hash, role: 'teacher', roleId: roles.teacher._id, permissions: roles.teacher.permissions, staffId: staff[2]._id, phone: staff[2].phone,
    sectionScopes: classes.flatMap((c) => c.sections.filter((s) => String(s.teacherId) === String(staff[2]._id)).map((s) => ({ classId: c._id, section: s.name }))) },
]);

// Families + students
const students = [];
const families = [];
for (let f = 0; f < 70; f += 1) {
  const surname = pickOne(SURNAMES);
  const fam = await Family.create({
    schoolId: S, guardianName: `${pickOne(FATHERS)} ${surname}`, cnic: `33100${String(1000000 + f * 7537).padStart(8, '0')}`,
    phone: `0300${String(2000000 + f * 1373).slice(-7)}`, address: `House ${f + 10}, Street ${(f % 9) + 1}, Faisalabad`,
    familyNo: await nextNo(S, 'family', 'F'),
  });
  fam.whatsapp = fam.phone; await fam.save();
  families.push(fam);
  const kids = 1 + Math.floor(rand() * 3);
  for (let k = 0; k < kids; k += 1) {
    const male = rand() > 0.5;
    const cls = pickOne(classes);
    const sec = pickOne(cls.sections).name;
    students.push(await Student.create({
      schoolId: S, familyId: fam._id, name: `${pickOne(male ? MALE : FEMALE)} ${surname}`, gender: male ? 'Male' : 'Female',
      classId: cls._id, section: sec, admissionNo: await nextNo(S, 'admission', 'ADM'),
      rollNo: String(Math.floor(rand() * 40) + 1), qrToken: randomToken(8),
      admissionDate: new Date(Date.now() - Math.floor(rand() * 900) * 86400000),
      discountPercent: k === 2 ? 20 : (rand() < 0.08 ? 50 : 0), discountReason: k === 2 ? 'Third sibling' : undefined,
      dob: new Date(2010 + Math.floor(rand() * 12), Math.floor(rand() * 12), 1 + Math.floor(rand() * 27)),
    }));
  }
}
// Demo parent login: first family
const demoFamily = families[0];
await User.create({ schoolId: S, name: demoFamily.guardianName, cnic: demoFamily.cnic, phone: demoFamily.phone, password: hash, role: 'parent', permissions: [], familyId: demoFamily._id });

// Funds
const examFund = await Fund.create({ schoolId: S, name: 'Exam Fund', defaultAmount: 500, classRates: classes.slice(11).map((c) => ({ classId: c._id, amount: 1000 })) });

// Three months of challans and payments; ~15% of families pay nothing recently (defaulters)
for (let m = 2; m >= 0; m -= 1) {
  const month = monthsBack(m);
  const due = new Date(`${month}-10T00:00:00Z`);
  await generateChallans(S, { month, dueDate: due, fundIds: m === 1 ? [examFund._id] : [], userId: owner._id });
  for (const fam of families) {
    const r = rand();
    if (r < 0.15 || (m === 0 && r < 0.45)) continue;
    const c = await Challan.findOne({ schoolId: S, familyId: fam._id, month }).lean();
    if (!c) continue;
    const amount = r < 0.25 ? Math.round(c.total / 2) : c.total;
    const p = await collectPayment(S, { familyId: fam._id, amount, method: pickOne(['cash', 'cash', 'cash', 'easypaisa', 'jazzcash', 'bank', '1bill']), userId: owner._id, sendReceipt: false });
    await Payment.updateOne({ _id: p.payment._id }, { date: new Date(due.getTime() - Math.floor(rand() * 8) * 86400000) });
  }
}

// Attendance for the last 20 weekdays
const days = [];
for (let i = 0; days.length < 20; i += 1) {
  const d = new Date(Date.now() - i * 86400000);
  if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) days.push(isoDay(d));
}
for (const date of days) {
  for (const cls of classes) {
    for (const sec of cls.sections) {
      const kids = students.filter((s) => String(s.classId) === String(cls._id) && s.section === sec.name);
      if (!kids.length) continue;
      const records = kids.map((s) => { const r = rand(); return { studentId: s._id, status: r < 0.07 ? 'A' : r < 0.12 ? 'L' : r < 0.14 ? 'LV' : 'P', method: 'manual', at: new Date(`${date}T03:00:00Z`) }; });
      await Attendance.create({ schoolId: S, date, classId: cls._id, section: sec.name, records, markedBy: owner._id });
    }
  }
  await StaffAttendance.create({ schoolId: S, date, records: staff.map((s) => ({ staffId: s._id, status: rand() < 0.05 ? 'A' : 'P', inTime: '07:45' })) });
}

// Exam with marks
const examStart = new Date(Date.now() - 40 * 86400000);
const exam = await Exam.create({
  schoolId: S, name: 'First Term 2026', term: 'First Term', startDate: examStart, endDate: new Date(examStart.getTime() + 8 * 86400000), published: true,
  classes: classes.map((c) => ({ classId: c._id, subjects: c.subjects.map((s, j) => ({ name: s.name, maxMarks: c.level === 'Montessori' ? 50 : 100, date: new Date(examStart.getTime() + j * 86400000) })) })),
});
await Exam.create({
  schoolId: S, name: 'Mid Term 2026', term: 'Mid Term', startDate: new Date(Date.now() + 12 * 86400000), endDate: new Date(Date.now() + 20 * 86400000),
  classes: classes.map((c) => ({ classId: c._id, subjects: c.subjects.map((s, j) => ({ name: s.name, maxMarks: 100, date: new Date(Date.now() + (12 + j) * 86400000) })) })),
});
const markDocs = [];
for (const s of students) {
  const cls = classes.find((c) => String(c._id) === String(s.classId));
  const ability = 0.45 + rand() * 0.5;
  for (const sub of cls.subjects) {
    const max = cls.level === 'Montessori' ? 50 : 100;
    markDocs.push({ schoolId: S, examId: exam._id, studentId: s._id, classId: cls._id, section: s.section, subject: sub.name, maxMarks: max, obtained: Math.max(0, Math.min(max, Math.round(max * (ability + (rand() - 0.5) * 0.25)))) });
  }
}
await Mark.insertMany(markDocs);

// Payroll for last month (paid) and this month (generated, unpaid)
for (const m of [monthsBack(1), monthsBack(0)]) {
  for (const s of staff) {
    const slip = await Payslip.create({ schoolId: S, staffId: s._id, month: m, basic: s.basicSalary, allowances: s.allowances, net: s.basicSalary + s.allowances, status: m === monthsBack(1) ? 'paid' : 'unpaid', paidOn: m === monthsBack(1) ? new Date() : undefined, method: 'bank' });
    if (slip.status === 'paid') await postSalaryPaid(S, slip, 'bank', owner._id);
  }
}

// Expenses
const expenseSpec = [['Utilities', 'Electricity bill (FESCO)', 48000], ['Utilities', 'Gas bill', 6500], ['Rent', 'Building rent', 120000], ['Maintenance', 'Generator service', 9000], ['Stationery', 'Exam paper printing', 14000], ['Other', 'Sports day refreshments', 22000]];
for (let m = 2; m >= 0; m -= 1) {
  for (const [category, description, amount] of expenseSpec) {
    if (m === 0 && rand() < 0.4) continue;
    const e = await Expense.create({ schoolId: S, date: new Date(`${monthsBack(m)}-${String(5 + Math.floor(rand() * 20)).padStart(2, '0')}T08:00:00Z`), category, description, amount: Math.round(amount * (0.9 + rand() * 0.2)), paidFrom: category === 'Rent' ? 'bank' : 'cash' });
    const j = await postExpense(S, e, owner._id);
    e.journalId = j._id; await e.save();
  }
}

// Diary, announcements, tasks, inquiries
for (const cls of classes.slice(3, 9)) {
  await Diary.create({ schoolId: S, date: isoDay(new Date()), classId: cls._id, section: 'A', subject: 'Maths', type: 'homework', text: 'Exercise 4.2, questions 1 to 10 in the notebook.', postedBy: owner._id });
  await Diary.create({ schoolId: S, date: isoDay(new Date()), classId: cls._id, section: 'A', subject: 'English', type: 'homework', text: 'Learn spellings of lesson 6 for tomorrow\'s test.', postedBy: owner._id });
}
await Announcement.create([
  { schoolId: S, title: 'Winter vacation schedule', body: 'School will remain closed for winter vacation from 22 December to 31 December. Classes resume on 1 January.', bodyUrdu: 'اسکول 22 دسمبر سے 31 دسمبر تک موسم سرما کی تعطیلات کے لیے بند رہے گا۔', audience: 'all_parents', channels: ['app'], createdBy: owner._id },
  { schoolId: S, title: 'Parent-teacher meeting', body: 'PTM for all classes will be held on Saturday from 9 am to 12 pm. Report cards will be shared.', audience: 'all_parents', channels: ['app'], createdBy: owner._id },
]);
const principal = await User.findOne({ email: 'principal@demo.school' });
await Task.create([
  { schoolId: S, title: 'Print mid-term date sheets', assignedTo: principal._id, createdBy: owner._id, dueDate: new Date(Date.now() + 3 * 86400000), priority: 'high' },
  { schoolId: S, title: 'Renew generator maintenance contract', assignedTo: principal._id, createdBy: owner._id, dueDate: new Date(Date.now() - 2 * 86400000) },
  { schoolId: S, title: 'Collect pending admission forms', createdBy: owner._id, dueDate: new Date(Date.now() + 7 * 86400000), priority: 'low' },
]);
await Inquiry.create([
  { schoolId: S, studentName: 'Hadia Rehman', guardianName: 'Abdul Rehman', phone: '03211234567', classApplied: 'Class 3', status: 'new' },
  { schoolId: S, studentName: 'Moiz Tahir', guardianName: 'Tahir Mehmood', phone: '03331234567', classApplied: 'Prep', status: 'contacted' },
  { schoolId: S, studentName: 'Laiba Noor', guardianName: 'Noor Ahmed', phone: '03451234567', classApplied: 'Class 6', status: 'test_scheduled' },
]);

console.log('\nSeed complete.');
console.log(`School slug (online admission form): ${school.slug}`);
console.log(`Students: ${students.length}  Families: ${families.length}  Staff: ${staff.length}`);
console.log(`Logins (password "${DEMO_PASSWORD}"):`);
console.log('  owner@demo.school | principal@demo.school | accounts@demo.school | teacher@demo.school');
console.log(`  parent: CNIC ${demoFamily.cnic}`);
await mongoose.disconnect();
