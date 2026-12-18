import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import Landing from './pages/Landing.jsx';
import { Login, Register } from './pages/Auth.jsx';
import PublicAdmission from './pages/PublicAdmission.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Assistant from './pages/Assistant.jsx';
import Students from './pages/Students.jsx';
import Families from './pages/Families.jsx';
import Admissions from './pages/Admissions.jsx';
import Classes from './pages/Classes.jsx';
import Attendance from './pages/Attendance.jsx';
import Exams from './pages/Exams.jsx';
import Diary from './pages/Diary.jsx';
import Fees from './pages/Fees.jsx';
import Accounts from './pages/Accounts.jsx';
import Expenses from './pages/Expenses.jsx';
import Staff from './pages/Staff.jsx';
import StaffAttendance from './pages/StaffAttendance.jsx';
import Payroll from './pages/Payroll.jsx';
import Announcements from './pages/Announcements.jsx';
import Helpdesk from './pages/Helpdesk.jsx';
import Messages from './pages/Messages.jsx';
import Tasks from './pages/Tasks.jsx';
import Reports from './pages/Reports.jsx';
import Audit from './pages/Audit.jsx';
import Settings from './pages/Settings.jsx';
import ParentApp from './parent/ParentApp.jsx';

function Protected({ children, parent }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="empty">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (parent && user.role !== 'parent') return <Navigate to="/app" replace />;
  if (!parent && user.role === 'parent') return <Navigate to="/parent" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/apply/:slug" element={<PublicAdmission />} />
      <Route path="/parent/*" element={<Protected parent><ParentApp /></Protected>} />
      <Route path="/app" element={<Protected><Layout /></Protected>}>
        <Route index element={<Dashboard />} />
        <Route path="assistant" element={<Assistant />} />
        <Route path="students" element={<Students />} />
        <Route path="families" element={<Families />} />
        <Route path="admissions" element={<Admissions />} />
        <Route path="classes" element={<Classes />} />
        <Route path="attendance" element={<Attendance />} />
        <Route path="exams" element={<Exams />} />
        <Route path="diary" element={<Diary />} />
        <Route path="fees" element={<Fees />} />
        <Route path="accounts" element={<Accounts />} />
        <Route path="expenses" element={<Expenses />} />
        <Route path="staff" element={<Staff />} />
        <Route path="staff-attendance" element={<StaffAttendance />} />
        <Route path="payroll" element={<Payroll />} />
        <Route path="announcements" element={<Announcements />} />
        <Route path="helpdesk" element={<Helpdesk />} />
        <Route path="messages" element={<Messages />} />
        <Route path="tasks" element={<Tasks />} />
        <Route path="reports" element={<Reports />} />
        <Route path="audit" element={<Audit />} />
        <Route path="settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
