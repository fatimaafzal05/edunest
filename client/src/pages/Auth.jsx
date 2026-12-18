import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { Logo } from '../components/Layout.jsx';
import { ErrorBox } from '../components/ui.jsx';

const DEMO = [['Owner', 'owner@demo.school'], ['Principal', 'principal@demo.school'], ['Accountant', 'accounts@demo.school'], ['Teacher', 'teacher@demo.school'], ['Parent', '3310001000000']];

function AuthArt() {
  return (
    <div className="auth-art">
      <Link to="/"><Logo light /></Link>
      <div>
        <h2>Run the school. <em>Skip the paperwork.</em></h2>
        <p>Fees, attendance, results and accounts in one place — and an assistant that answers on WhatsApp.</p>
      </div>
      <div className="auth-chat" aria-hidden="true">
        <div className="me">Aaj kitni fees aayi?</div>
        <div>Aaj Rs 64,300 collect hui — 7 receipts. Hazri 89% rahi.</div>
        <div className="me">Class 5 ke top 3?</div>
        <div>Areeba 94%, Ahmed 91%, Hira 89%.</div>
      </div>
    </div>
  );
}

export function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ login: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const u = await login(f.login, f.password);
      nav(u.role === 'parent' ? '/parent' : '/app');
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };
  return (
    <div className="auth-split">
      <AuthArt />
      <div className="auth-form">
        <form className="stack" onSubmit={submit}>
          <div><h1 style={{ fontSize: 32 }}>Welcome back</h1><p className="muted">Staff sign in with their email. Parents use the guardian CNIC.</p></div>
          <ErrorBox error={err} />
          <label className="field">Email or CNIC<input autoFocus value={f.login} onChange={(e) => setF({ ...f, login: e.target.value })} required /></label>
          <label className="field">Password<input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></label>
          <button className="primary" disabled={busy} style={{ width: '100%', justifyContent: 'center', padding: '12px 16px' }}>{busy ? 'Signing in…' : 'Sign in'}</button>
          <div>
            <p className="small muted" style={{ margin: '6px 0' }}>Try the demo school (password <b>demo12345</b>):</p>
            <div className="demo-logins">
              {DEMO.map(([label, login]) => <button type="button" key={login} onClick={() => setF({ login, password: 'demo12345' })}>{label}<small>{login}</small></button>)}
            </div>
          </div>
          <p className="small muted">New school? <Link to="/register">Create your school account</Link></p>
        </form>
      </div>
    </div>
  );
}

export function Register() {
  const { register } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ schoolName: '', city: '', phone: '', ownerName: '', email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await register(f); nav('/app'); } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };
  return (
    <div className="auth-split">
      <AuthArt />
      <div className="auth-form">
      <form className="stack" onSubmit={submit} style={{ maxWidth: 520 }}>
        <div><h1 style={{ fontSize: 32 }}>Create your school</h1><p className="muted">Classes, chart of accounts and roles are set up for you.</p></div>
        <ErrorBox error={err} />
        <div className="form-grid">
          <label className="field full">School name<input value={f.schoolName} onChange={set('schoolName')} required /></label>
          <label className="field">City<input value={f.city} onChange={set('city')} /></label>
          <label className="field">Owner WhatsApp<input value={f.phone} onChange={set('phone')} placeholder="03xx xxxxxxx" /></label>
          <label className="field full">Your name<input value={f.ownerName} onChange={set('ownerName')} required /></label>
          <label className="field">Email<input type="email" value={f.email} onChange={set('email')} required /></label>
          <label className="field">Password (8+ characters)<input type="password" minLength={8} value={f.password} onChange={set('password')} required /></label>
        </div>
        <button className="primary" disabled={busy}>{busy ? 'Creating…' : 'Create school'}</button>
        <p className="small muted">Already registered? <Link to="/login">Sign in</Link></p>
      </form>
      </div>
    </div>
  );
}
