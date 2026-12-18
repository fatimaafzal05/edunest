import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth.jsx';
import { get, post, del, rs, fmtDate, monthLabel, thisMonth } from '../api.js';
import { useFetch, Tabs, Badge, ErrorBox, Loading, DataTable, Stat } from '../components/ui.jsx';
import { Logo } from '../components/Layout.jsx';

const STATUS = { P: ['Present', 'good'], A: ['Absent', 'bad'], L: ['Late', 'warn'], LV: ['Leave', 'brand'] };

function ChildPicker({ children, value, onChange }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Child">
      {children.map((c) => <option key={c._id} value={c._id}>{c.name} ({c.classId?.name}{c.section ? ` ${c.section}` : ''})</option>)}
    </select>
  );
}

function Home({ home }) {
  return (
    <div className="stack">
      <div className="grid g2">
        <Stat label="Total dues" value={rs(home.fees.total)} sub={home.fees.challans.length ? `${home.fees.challans.length} open challan(s)` : 'All clear'} />
        <Stat label="Children enrolled" value={home.children.length} sub={home.family?.familyNo ? `Family ${home.family.familyNo}` : ''} />
      </div>
      {home.children.map((c) => {
        const st = home.todayStatus[c._id];
        return (
          <div className="card row between" key={c._id}>
            <div><h3 style={{ margin: 0 }}>{c.name}</h3><div className="muted small">{c.classId?.name}{c.section ? ` · Section ${c.section}` : ''}{c.rollNo ? ` · Roll ${c.rollNo}` : ''}</div></div>
            {st ? <Badge tone={STATUS[st][1]}>{STATUS[st][0]}</Badge> : <Badge>Not marked yet</Badge>}
          </div>
        );
      })}
    </div>
  );
}

function AttendanceTab({ children }) {
  const [child, setChild] = useState(children[0]?._id);
  const [month, setMonth] = useState(thisMonth());
  const { data, error } = useFetch(child ? `/parent/children/${child}/attendance?month=${month}` : null);
  const map = new Map((data || []).map((d) => [d.date, d.status]));
  const [y, m] = month.split('-').map(Number);
  const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const offset = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Monday first
  const counts = { P: 0, A: 0, L: 0, LV: 0 };
  (data || []).forEach((d) => { if (counts[d.status] != null) counts[d.status] += 1; });
  return (
    <div className="stack">
      <div className="row">
        <ChildPicker children={children} value={child} onChange={setChild} />
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month" />
      </div>
      <ErrorBox error={error} />
      <div className="card">
        <h3>{monthLabel(month)}</h3>
        <div className="cal" style={{ marginBottom: 6 }}>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} style={{ background: 'transparent', fontWeight: 700 }}>{d}</div>)}</div>
        <div className="cal">
          {Array.from({ length: offset }).map((_, i) => <div key={`e${i}`} style={{ background: 'transparent' }} />)}
          {Array.from({ length: daysIn }).map((_, i) => {
            const date = `${month}-${String(i + 1).padStart(2, '0')}`;
            const st = map.get(date);
            return <div key={date} className={st || ''} title={st ? STATUS[st][0] : 'No record'}>{i + 1}</div>;
          })}
        </div>
        <div className="row small" style={{ marginTop: 12 }}>
          {Object.entries(STATUS).map(([k, [label, tone]]) => <Badge key={k} tone={tone}>{`${label}: ${counts[k]}`}</Badge>)}
        </div>
      </div>
    </div>
  );
}

function ResultsTab({ children }) {
  const [child, setChild] = useState(children[0]?._id);
  const { data, error, loading } = useFetch(child ? `/parent/children/${child}/results` : null);
  return (
    <div className="stack">
      <ChildPicker children={children} value={child} onChange={setChild} />
      <ErrorBox error={error} />
      {loading ? <Loading /> : !data?.length ? <div className="empty">No published results yet.</div> : data.map((r) => (
        <div className="doc" key={r.examId}>
          <h2>{r.school?.name}</h2>
          <div className="sub">{r.exam} · Report card</div>
          <div className="row between small" style={{ marginBottom: 10 }}>
            <span><b>{r.name}</b> · {r.class}{r.section ? ` ${r.section}` : ''}</span>
            <span>Roll {r.rollNo || '-'} · Adm {r.admissionNo || '-'}</span>
          </div>
          <table>
            <thead><tr><th>Subject</th><th className="num">Max</th><th className="num">Obtained</th><th>Grade</th></tr></thead>
            <tbody>
              {r.subjects.map((s) => <tr key={s.subject}><td>{s.subject}</td><td className="num">{s.max}</td><td className="num">{s.obtained ?? '-'}</td><td>{s.grade}</td></tr>)}
              <tr><td><b>Total</b></td><td className="num"><b>{r.max}</b></td><td className="num"><b>{r.obtained}</b></td><td><b>{r.grade}</b></td></tr>
            </tbody>
          </table>
          <div className="row between" style={{ marginTop: 10 }}>
            <span>Percentage: <b>{r.percent}%</b></span>
            <span>Position: <b>{r.position ?? '-'}</b> of {r.classSize}</span>
            <Badge>{r.status}</Badge>
          </div>
          {r.remark && <p style={{ marginTop: 10 }}><b>Remarks:</b> {r.remark}</p>}
        </div>
      ))}
    </div>
  );
}

function FeesTab() {
  const { data, error, reload } = useFetch('/parent/fees');
  const [v, setV] = useState({ method: 'bank' });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const onFile = (file) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { setErr('Screenshot must be under 2 MB'); return; }
    const reader = new FileReader();
    reader.onload = () => setV((p) => ({ ...p, proofUrl: reader.result }));
    reader.readAsDataURL(file);
  };
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr(''); setMsg('');
    try {
      await post('/parent/fees/proof', { ...v, amount: Number(v.amount) });
      setMsg('Payment proof sent. The office will confirm it shortly.');
      setV({ method: 'bank' });
      e.target.reset();
      reload();
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };
  if (!data) return error ? <ErrorBox error={error} /> : <Loading />;
  return (
    <div className="stack">
      <Stat label="Total due" value={rs(data.total)} />
      <h3>Open challans</h3>
      <DataTable rows={data.challans} empty="No dues. Thank you!" columns={[
        { key: 'month', label: 'Month', render: (c) => monthLabel(c.month) },
        { key: 'consumerNo', label: 'Bill consumer no.', render: (c) => <code>{c.consumerNo}</code> },
        { key: 'dueDate', label: 'Due', render: (c) => fmtDate(c.dueDate) },
        { key: 'bal', label: 'Balance', num: true, render: (c) => rs(c.total - c.paid) },
      ]} />
      <p className="muted small">Pay through any bank app, Easypaisa or JazzCash using the bill consumer number, or transfer and upload the screenshot below.</p>
      <form className="card stack" onSubmit={submit}>
        <h3>Upload payment proof</h3>
        <ErrorBox error={err} />
        {msg && <div className="alert ok">{msg}</div>}
        <div className="form-grid">
          <label className="field">Amount (Rs)<input type="number" min="1" required value={v.amount || ''} onChange={(e) => setV({ ...v, amount: e.target.value })} /></label>
          <label className="field">Paid via
            <select value={v.method} onChange={(e) => setV({ ...v, method: e.target.value })}>
              <option value="bank">Bank transfer</option><option value="easypaisa">Easypaisa</option><option value="jazzcash">JazzCash</option><option value="1bill">1Bill</option>
            </select>
          </label>
          <label className="field">Transaction ID / reference<input value={v.reference || ''} onChange={(e) => setV({ ...v, reference: e.target.value })} /></label>
          <label className="field">Screenshot<input type="file" accept="image/*" onChange={(e) => onFile(e.target.files[0])} /></label>
        </div>
        <button className="primary" disabled={busy}>{busy ? 'Sending…' : 'Send to school'}</button>
      </form>
      <h3>Payment history</h3>
      <DataTable rows={data.payments} empty="No payments yet" columns={[
        { key: 'date', label: 'Date', render: (p) => fmtDate(p.date) },
        { key: 'receiptNo', label: 'Receipt' },
        { key: 'method', label: 'Method' },
        { key: 'status', label: 'Status', render: (p) => <Badge>{p.status}</Badge> },
        { key: 'amount', label: 'Amount', num: true, render: (p) => rs(p.amount) },
      ]} />
    </div>
  );
}

function DiaryTab() {
  const { data, error, setData } = useFetch('/parent/diary');
  const seen = async (d) => {
    await post(`/parent/diary/${d._id}/seen`);
    setData(data.map((x) => (x._id === d._id ? { ...x, seen: true } : x)));
  };
  if (!data) return error ? <ErrorBox error={error} /> : <Loading />;
  if (!data.length) return <div className="empty">No homework in the last 7 days.</div>;
  return (
    <div className="stack">
      {data.map((d) => (
        <div className="card" key={d._id}>
          <div className="row between">
            <b>{d.subject || 'Note'} · {d.classId?.name}{d.section ? ` ${d.section}` : ''}</b>
            <span className="muted small">{fmtDate(d.date)} <Badge tone="brand">{d.type}</Badge></span>
          </div>
          <p style={{ whiteSpace: 'pre-wrap' }}>{d.text}</p>
          {d.attachments?.map((a) => <a key={a} href={a} target="_blank" rel="noreferrer">Attachment</a>)}
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            {d.seen ? <Badge tone="good">Seen</Badge> : <button className="sm" onClick={() => seen(d)}>Mark seen</button>}
          </div>
        </div>
      ))}
    </div>
  );
}

function NoticesTab() {
  const { data, error } = useFetch('/parent/announcements');
  if (!data) return error ? <ErrorBox error={error} /> : <Loading />;
  if (!data.length) return <div className="empty">No notices.</div>;
  return (
    <div className="stack">
      {data.map((a) => (
        <div className="card" key={a._id}>
          <div className="row between"><h3 style={{ margin: 0 }}>{a.title}</h3><span className="muted small">{fmtDate(a.createdAt)}</span></div>
          <p style={{ whiteSpace: 'pre-wrap' }}>{a.body}</p>
          {a.bodyUrdu && <p className="urdu">{a.bodyUrdu}</p>}
        </div>
      ))}
    </div>
  );
}

function MessagesTab({ children }) {
  const { data, error, reload } = useFetch('/parent/threads');
  const [open, setOpen] = useState(null);
  const [nv, setNv] = useState({ studentId: children[0]?._id });
  const [reply, setReply] = useState('');
  const [err, setErr] = useState('');
  const create = async (e) => {
    e.preventDefault(); setErr('');
    try { await post('/parent/threads', nv); setNv({ studentId: children[0]?._id }); reload(); } catch (ex) { setErr(ex.message); }
  };
  const send = async () => {
    if (!reply.trim()) return;
    try { const t = await post(`/parent/threads/${open._id}/reply`, { text: reply }); setOpen({ ...open, messages: t.messages }); setReply(''); reload(); } catch (ex) { setErr(ex.message); }
  };
  if (open) {
    return (
      <div className="stack">
        <button className="sm" onClick={() => setOpen(null)}>← All messages</button>
        <h3>{open.subject}</h3>
        <ErrorBox error={err} />
        <div className="chat-log" style={{ borderRadius: 'var(--radius)' }}>
          {open.messages.map((m, i) => (
            <div key={i} className={`bubble ${m.from === 'parent' ? 'user' : 'assistant'}`}>
              {m.text}<div className="tools">{m.from === 'parent' ? 'You' : m.name || 'School'} · {fmtDate(m.at)}</div>
            </div>
          ))}
        </div>
        <div className="chat-input" style={{ borderTop: '1px solid var(--line)', borderRadius: 'var(--radius)' }}>
          <input value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a reply…" onKeyDown={(e) => e.key === 'Enter' && send()} />
          <button className="primary" onClick={send}>Send</button>
        </div>
      </div>
    );
  }
  return (
    <div className="stack">
      <form className="card stack" onSubmit={create}>
        <h3>Message the school</h3>
        <ErrorBox error={err} />
        <div className="form-grid">
          <label className="field">About<ChildPicker children={children} value={nv.studentId} onChange={(id) => setNv({ ...nv, studentId: id })} /></label>
          <label className="field">Subject<input value={nv.subject || ''} onChange={(e) => setNv({ ...nv, subject: e.target.value })} placeholder="e.g. Leave request" /></label>
          <label className="field full">Message<textarea required value={nv.text || ''} onChange={(e) => setNv({ ...nv, text: e.target.value })} /></label>
        </div>
        <button className="primary">Send</button>
      </form>
      <ErrorBox error={error} />
      <DataTable rows={data} empty="No conversations yet" onRow={setOpen} columns={[
        { key: 'subject', label: 'Subject' },
        { key: 'student', label: 'Child', render: (t) => t.studentId?.name },
        { key: 'status', label: 'Status', render: (t) => <Badge>{t.status}</Badge> },
        { key: 'last', label: 'Last message', render: (t) => fmtDate(t.lastMessageAt) },
      ]} />
    </div>
  );
}

const SUGGESTIONS = ['Is mahine kitni fees baqi hai?', 'How was my child\'s attendance this month?', 'Aaj ka homework kya hai?', 'Last exam mein result kaisa raha?', 'اگلے امتحانات کب ہیں؟'];

function AskAI() {
  const [turns, setTurns] = useState([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const logRef = useRef(null);
  useEffect(() => { get('/ai/history').then((t) => setTurns(t.map((x) => ({ role: x.role, text: x.text })))).catch(() => {}); }, []);
  useEffect(() => { logRef.current?.scrollTo(0, logRef.current.scrollHeight); }, [turns, busy]);
  const send = async (q) => {
    const message = (q ?? text).trim();
    if (!message || busy) return;
    setTurns((t) => [...t, { role: 'user', text: message }]);
    setText(''); setBusy(true); setErr('');
    try {
      const r = await post('/ai/chat', { message });
      setTurns((t) => [...t, { role: 'assistant', text: r.reply }]);
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };
  const clear = async () => { await del('/ai/history'); setTurns([]); };
  return (
    <div className="stack">
      <div className="row between">
        <span className="muted small">Ask in English, Urdu or Roman Urdu. The assistant only sees your own children.</span>
        <button className="sm ghost" onClick={clear}>New chat</button>
      </div>
      <ErrorBox error={err} />
      <div className="chat" style={{ height: 'calc(100vh - 260px)' }}>
        <div className="chat-log" ref={logRef}>
          {!turns.length && <div className="chips">{SUGGESTIONS.map((s) => <button key={s} onClick={() => send(s)}>{s}</button>)}</div>}
          {turns.map((t, i) => <div key={i} className={`bubble ${t.role}`} dir="auto">{t.text}</div>)}
          {busy && <div className="bubble assistant muted">Looking that up…</div>}
        </div>
        <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type your question…" dir="auto" aria-label="Question" />
          <button className="primary" disabled={busy}>Ask</button>
        </form>
      </div>
    </div>
  );
}

export default function ParentApp() {
  const { logout } = useAuth();
  const { data: home, error } = useFetch('/parent/home');
  const [tab, setTab] = useState('home');
  const tabs = [['home', 'Home'], ['attendance', 'Attendance'], ['results', 'Results'], ['fees', 'Fees'], ['diary', 'Diary'], ['notices', 'Notices'], ['messages', 'Messages']];
  if (home?.school?.parentAI !== false) tabs.push(['ai', 'Ask AI']);
  return (
    <div style={{ minHeight: '100vh' }}>
      <div className="parent-top">
        <div className="parent-bar">
          <Logo light />
          <button className="sm" onClick={logout}>Sign out</button>
        </div>
        <div className="parent-hello">
          <span>{home?.school?.name || 'Parent portal'}</span>
          <h1>Assalam-o-Alaikum{home?.family?.guardianName ? `, ${home.family.guardianName}` : ''}</h1>
        </div>
      </div>
      <div style={{ maxWidth: 760, margin: '-26px auto 0', padding: '0 16px 40px', position: 'relative' }}>
        <ErrorBox error={error} />
        {!home ? <Loading /> : (
          <>
            <div className="tabs-scroll"><Tabs tabs={tabs} value={tab} onChange={setTab} /></div>
            {!home.children.length && tab !== 'notices' && tab !== 'ai' ? <div className="empty">No active children are linked to this account.</div> : (
              <>
                {tab === 'home' && <Home home={home} />}
                {tab === 'attendance' && <AttendanceTab children={home.children} />}
                {tab === 'results' && <ResultsTab children={home.children} />}
                {tab === 'fees' && <FeesTab />}
                {tab === 'diary' && <DiaryTab />}
                {tab === 'notices' && <NoticesTab />}
                {tab === 'messages' && <MessagesTab children={home.children} />}
                {tab === 'ai' && <AskAI />}
              </>
            )}
            {home.school.phone && <p className="muted small" style={{ textAlign: 'center', marginTop: 24 }}>School office: {home.school.phone}</p>}
          </>
        )}
      </div>
    </div>
  );
}
