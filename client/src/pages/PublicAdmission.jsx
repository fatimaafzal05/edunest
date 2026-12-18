import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';

const FIELDS = [
  ['studentName', 'Student name', 'text', true], ['guardianName', 'Father / guardian name', 'text', true],
  ['phone', 'Phone (WhatsApp)', 'tel', true], ['cnic', 'Guardian CNIC', 'text'],
  ['classApplied', 'Class applying for', 'text'], ['dob', 'Date of birth', 'date'],
  ['previousSchool', 'Previous school', 'text'],
];

export default function PublicAdmission() {
  const { slug } = useParams();
  const [school, setSchool] = useState(null);
  const [v, setV] = useState({});
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`/api/public/school/${slug}`).then((r) => (r.ok ? r.json() : Promise.reject())).then(setSchool).catch(() => setErr('School not found'));
  }, [slug]);

  const set = (k, val) => setV((p) => ({ ...p, [k]: val }));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const r = await fetch(`/api/public/admission/${slug}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(v) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Could not submit');
      setDone(true);
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };

  return (
    <div className="auth-wrap">
      <div className="card" style={{ width: '100%', maxWidth: 620 }}>
        <h1>{school?.name || 'Online admission'}</h1>
        {school && <p className="muted">{[school.address, school.city, school.phone].filter(Boolean).join(' · ')}</p>}
        <p className="urdu" style={{ margin: '0 0 12px' }}>داخلہ فارم</p>
        {done ? (
          <div className="alert ok">Thank you! Your application has been received. The school office will contact you on WhatsApp soon.</div>
        ) : (
          <form onSubmit={submit} className="stack">
            {err && <div className="alert" role="alert">{err}</div>}
            <div className="form-grid">
              {FIELDS.map(([k, label, type, req]) => (
                <label key={k} className="field">{label}<input type={type} required={req} value={v[k] || ''} onChange={(e) => set(k, e.target.value)} /></label>
              ))}
              <label className="field">Gender
                <select value={v.gender || ''} onChange={(e) => set('gender', e.target.value)}>
                  <option value="">Select…</option><option>Male</option><option>Female</option>
                </select>
              </label>
              <label className="field full">Message (optional)<textarea value={v.message || ''} onChange={(e) => set('message', e.target.value)} maxLength={1000} /></label>
            </div>
            <button className="primary" disabled={busy || !school}>{busy ? 'Submitting…' : 'Submit application'}</button>
          </form>
        )}
      </div>
    </div>
  );
}
