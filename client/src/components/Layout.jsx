import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth.jsx';

export const Logo = ({ light }) => (
  <span className="logo" style={light ? { color: '#fff' } : undefined}>
    <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#7ef0c2" /><path d="M7.5 21c0-5.2 3.8-9.5 8.5-9.5s8.5 4.3 8.5 9.5" fill="none" stroke="#062118" strokeWidth="2.8" strokeLinecap="round" /><circle cx="16" cy="20.5" r="3.2" fill="#062118" /></svg>
    <span>Edu<span style={{ fontWeight: 500 }}>Nest</span></span>
  </span>
);

const NAV = [
  ['Overview', [
    ['/app', 'Dashboard', 'reports.view'],
    ['/app/assistant', 'AI Assistant', 'ai.owner'],
    ['/app/tasks', 'Tasks', 'tasks.view'],
  ]],
  ['Students', [
    ['/app/students', 'Students', 'students.view'],
    ['/app/families', 'Families', 'families.view'],
    ['/app/admissions', 'Admissions', 'admissions.view'],
    ['/app/classes', 'Classes & sections', 'classes.view'],
  ]],
  ['Academics', [
    ['/app/attendance', 'Attendance', 'attendance.view'],
    ['/app/exams', 'Exams & results', 'exams.view'],
    ['/app/diary', 'Diary & homework', 'diary.view'],
  ]],
  ['Finance', [
    ['/app/fees', 'Fees & challans', 'fees.view'],
    ['/app/accounts', 'Accounts & ledger', 'accounts.view'],
    ['/app/expenses', 'Expenses', 'expenses.view'],
  ]],
  ['Staff', [
    ['/app/staff', 'Staff & HR', 'staff.view'],
    ['/app/staff-attendance', 'Staff attendance', 'staffAttendance.view'],
    ['/app/payroll', 'Payroll', 'payroll.view'],
  ]],
  ['Communication', [
    ['/app/announcements', 'Circulars', 'announcements.view'],
    ['/app/helpdesk', 'Parent helpdesk', 'helpdesk.view'],
    ['/app/messages', 'WhatsApp log', 'announcements.view'],
  ]],
  ['Admin', [
    ['/app/reports', 'Reports', 'reports.view'],
    ['/app/audit', 'Audit log', 'audit.view'],
    ['/app/settings', 'Settings', 'settings.view'],
  ]],
];

export default function Layout() {
  const { user, can, logout, logoutAll } = useAuth();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  return (
    <div className="shell">
      <aside className={`side no-print ${open ? 'open' : ''}`} onClick={() => setOpen(false)}>
        <div className="brand"><Logo light /></div>
        {!can('reports.view') && <NavLink end to="/app" className={({ isActive }) => (isActive ? 'active' : '')}>Home</NavLink>}
        {NAV.map(([group, items]) => {
          const visible = items.filter(([, , p]) => can(p));
          if (!visible.length) return null;
          return (
            <div key={group}>
              <div className="group">{group}</div>
              {visible.map(([to, label]) => <NavLink key={to} to={to} end={to === '/app'} className={({ isActive }) => (isActive ? 'active' : '')}>{label}</NavLink>)}
            </div>
          );
        })}
        {can('ai.owner') && (
          <div className="side-foot">
            <b>Ask EduNest AI</b>
            Fees, attendance, results — ask in English or Urdu.
            <NavLink to="/app/assistant">Open assistant</NavLink>
          </div>
        )}
      </aside>
      <div className="main">
        <div className="topbar no-print">
          <div className="row">
            <button className="menu-btn sm" onClick={() => setOpen(!open)} aria-label="Menu">☰</button>
            <b>{user.school?.name}</b>
            <span className="badge brand">{user.role}</span>
          </div>
          <div className="row">
            <button className="sm ghost" onClick={() => { if (confirm('Sign out on every device?')) logoutAll(); }}>Sign out everywhere</button>
            <button className="sm" onClick={logout}>Sign out</button>
            <span className="avatar" title={user.name}>{(user.name || '?').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</span>
          </div>
        </div>
        <div className="content" key={loc.pathname}><Outlet /></div>
      </div>
    </div>
  );
}
