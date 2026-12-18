import { useEffect, useRef, useState } from 'react';
import { get, post, todayISO } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useClasses, PageHead, Tabs, ErrorBox, ClassPicker, DataTable, useFetch, Badge } from '../components/ui.jsx';

const STATUSES = [['P', 'Present'], ['A', 'Absent'], ['L', 'Late'], ['LV', 'Leave']];

function Register() {
  const classes = useClasses();
  const [sel, setSel] = useState({ classId: '', section: '', date: todayISO() });
  const [sheet, setSheet] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const cls = classes.find((c) => c._id === sel.classId);
  const needSection = cls?.sections?.length > 0;

  useEffect(() => {
    setSheet(null); setMsg('');
    if (!sel.classId || (needSection && !sel.section)) return;
    get(`/attendance/sheet?classId=${sel.classId}&section=${sel.section}&date=${sel.date}`).then(setSheet).catch((e) => setErr(e.message));
  }, [sel.classId, sel.section, sel.date, needSection]);

  const mark = (id, status) => setSheet((s) => ({ ...s, students: s.students.map((x) => (x._id === id ? { ...x, status } : x)) }));
  const all = (status) => setSheet((s) => ({ ...s, students: s.students.map((x) => ({ ...x, status })) }));
  const save = async () => {
    setBusy(true); setErr('');
    try {
      const r = await post('/attendance', { classId: sel.classId, section: sel.section, date: sel.date, records: sheet.students.map((x) => ({ studentId: x._id, status: x.status })) });
      setMsg(`Saved ${r.saved} records.${r.alerts ? ` WhatsApp absence alerts sent to ${r.alerts} parents.` : ''}`);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const counts = sheet ? Object.fromEntries(STATUSES.map(([k]) => [k, sheet.students.filter((x) => x.status === k).length])) : {};
  return (
    <div className="stack">
      <div className="row">
        <ClassPicker classes={classes} classId={sel.classId} section={sel.section} requireSection onChange={(c, s) => setSel({ ...sel, classId: c, section: s })} />
        <input type="date" value={sel.date} max={todayISO()} onChange={(e) => setSel({ ...sel, date: e.target.value })} />
      </div>
      <ErrorBox error={err} />
      {msg && <div className="alert ok">{msg}</div>}
      {sheet && (
        <>
          <div className="row between">
            <div className="row">{STATUSES.map(([k, l]) => <span key={k} className="badge">{l}: {counts[k]}</span>)}<span className="muted small">{sheet.marked ? 'Already marked, you are editing' : 'Not marked yet'}</span></div>
            <div className="row"><button className="sm" onClick={() => all('P')}>All present</button><button className="primary" disabled={busy || sheet.students.some((x) => !x.status)} onClick={save}>Save register</button></div>
          </div>
          <DataTable rows={sheet.students} columns={[
            { key: 'rollNo', label: 'Roll' }, { key: 'name', label: 'Student', render: (r) => <b>{r.name}</b> },
            { key: 's', label: 'Status', render: (r) => (
              <div className="att-btns" role="group" aria-label={`Status for ${r.name}`}>
                {STATUSES.map(([k, l]) => <button key={k} title={l} className={`${k} ${r.status === k ? 'on' : ''}`} onClick={() => mark(r._id, k)}>{k}</button>)}
              </div>
            ) },
          ]} />
        </>
      )}
    </div>
  );
}

// QR scanner: works with a USB barcode scanner (types the code + Enter) or the camera via the browser BarcodeDetector API.
function Scanner() {
  const [code, setCode] = useState('');
  const [log, setLog] = useState([]);
  const [cam, setCam] = useState(false);
  const [err, setErr] = useState('');
  const [lateAfter, setLateAfter] = useState('08:15');
  const videoRef = useRef(null);
  const inputRef = useRef(null);
  const last = useRef({ t: '', at: 0 });

  const submit = async (token) => {
    const t = token.trim();
    if (!t || (last.current.t === t && Date.now() - last.current.at < 4000)) return;
    last.current = { t, at: Date.now() };
    try {
      const r = await post('/attendance/scan', { token: t, lateAfter });
      setLog((l) => [{ ...r, ok: true }, ...l].slice(0, 50)); setErr('');
    } catch (e) { setErr(`${t}: ${e.message}`); }
    setCode(''); inputRef.current?.focus();
  };

  useEffect(() => {
    if (!cam) return undefined;
    let stream; let timer; let stopped = false;
    (async () => {
      if (!('BarcodeDetector' in window)) { setErr('This browser has no camera QR support; use Chrome on Android/desktop or a USB scanner.'); setCam(false); return; }
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      videoRef.current.srcObject = stream; await videoRef.current.play();
      const tick = async () => {
        if (stopped) return;
        try { const codes = await detector.detect(videoRef.current); if (codes[0]) await submit(codes[0].rawValue); } catch { /* frame not ready */ }
        timer = setTimeout(tick, 400);
      };
      tick();
    })().catch((e) => { setErr(e.message); setCam(false); });
    return () => { stopped = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam]);

  const closeDay = async () => {
    if (!confirm('Mark every student who has not scanned today as absent and alert their parents?')) return;
    const r = await post('/attendance/close-day', {});
    setLog((l) => [{ student: { name: `${r.markedAbsent} students marked absent` }, status: 'A', time: '' }, ...l]);
  };

  return (
    <div className="grid g2">
      <div className="card stack">
        <h3>Scan ID cards</h3>
        <form className="row" onSubmit={(e) => { e.preventDefault(); submit(code); }}>
          <input ref={inputRef} autoFocus value={code} onChange={(e) => setCode(e.target.value)} placeholder="Scan or type card code" className="grow" />
          <button className="primary">Mark</button>
        </form>
        <div className="row"><label className="field">Late after<input type="time" value={lateAfter} onChange={(e) => setLateAfter(e.target.value)} /></label>
          <button onClick={() => setCam(!cam)}>{cam ? 'Stop camera' : 'Use camera'}</button>
          <button className="danger" onClick={closeDay}>Close today</button></div>
        {cam && <video ref={videoRef} muted playsInline style={{ width: '100%', borderRadius: 8, background: '#000' }} />}
        <ErrorBox error={err} />
      </div>
      <div className="card">
        <h3>Scanned now</h3>
        {log.length === 0 && <p className="muted">No scans yet.</p>}
        {log.map((x, i) => <div key={i} className="row between" style={{ padding: '4px 0', borderBottom: '1px solid var(--line-2)' }}><span><b>{x.student?.name}</b> <span className="muted">{x.student?.class} {x.student?.section}</span></span><span><Badge tone={x.status === 'P' ? 'good' : x.status === 'L' ? 'warn' : 'bad'}>{x.status}</Badge> {x.time}</span></div>)}
      </div>
    </div>
  );
}

function Report() {
  const classes = useClasses();
  const [f, setF] = useState({ from: todayISO().slice(0, 8) + '01', to: todayISO(), classId: '' });
  const { data } = useFetch(`/attendance/report?from=${f.from}&to=${f.to}${f.classId ? `&classId=${f.classId}` : ''}`, [f.from, f.to, f.classId]);
  return (
    <div className="stack">
      <div className="row">
        <input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /> to
        <input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />
        <ClassPicker classes={classes} classId={f.classId} onChange={(c) => setF({ ...f, classId: c })} allowAllSections={false} />
      </div>
      <DataTable rows={data} columns={[
        { key: 'name', label: 'Student' }, { key: 'class', label: 'Class', render: (r) => `${r.class} ${r.section || ''}` },
        { key: 'P', label: 'P', num: true }, { key: 'A', label: 'A', num: true }, { key: 'L', label: 'Late', num: true }, { key: 'LV', label: 'Leave', num: true },
        { key: 'percent', label: 'Attendance', num: true, render: (r) => <Badge tone={r.percent < 75 ? 'bad' : r.percent < 90 ? 'warn' : 'good'}>{r.percent}%</Badge> },
      ]} />
    </div>
  );
}

export default function Attendance() {
  const { can } = useAuth();
  const [tab, setTab] = useState('register');
  return (
    <div>
      <PageHead title="Attendance" sub="Mark by tap or scan QR ID cards. Parents of absent students get a WhatsApp alert instantly." />
      <Tabs value={tab} onChange={setTab} tabs={[['register', 'Class register'], ...(can('attendance.mark') ? [['scan', 'QR scanner']] : []), ['report', 'Report']]} />
      {tab === 'register' && <Register />}
      {tab === 'scan' && <Scanner />}
      {tab === 'report' && <Report />}
    </div>
  );
}
