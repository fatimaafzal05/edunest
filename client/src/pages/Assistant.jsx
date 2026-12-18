import { useEffect, useRef, useState } from 'react';
import { get, post, del } from '../api.js';
import { PageHead, ErrorBox, useFetch } from '../components/ui.jsx';

const SUGGESTIONS = [
  'How much fee was collected this month?',
  'Top 5 defaulters and how much they owe',
  'Aaj kitne bachay absent hain?',
  'Class 5 ke toppers batao',
  'اس ماہ کا منافع کتنا ہے؟',
  'Compare collection this month vs last month',
  'Which staff salaries are unpaid?',
];

export function Chat({ suggestions = SUGGESTIONS }) {
  const [turns, setTurns] = useState([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const logRef = useRef(null);
  const { data: status } = useFetch('/ai/status');

  useEffect(() => { get('/ai/history').then((t) => setTurns(t.map((x) => ({ role: x.role, text: x.text })))).catch(() => {}); }, []);
  useEffect(() => { logRef.current?.scrollTo(0, logRef.current.scrollHeight); }, [turns, busy]);

  const send = async (msg) => {
    const m = (msg ?? text).trim();
    if (!m || busy) return;
    setText(''); setErr('');
    setTurns((t) => [...t, { role: 'user', text: m }]);
    setBusy(true);
    try {
      const r = await post('/ai/chat', { message: m });
      setTurns((t) => [...t, { role: 'assistant', text: r.reply, tools: r.tools }]);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const reset = async () => { await del('/ai/history'); setTurns([]); };

  return (
    <div className="stack">
      {status && !status.enabled && <div className="alert info">The AI assistant needs ANTHROPIC_API_KEY on the server. Everything else works without it.</div>}
      <ErrorBox error={err} />
      <div className="chat">
        <div className="chat-log" ref={logRef} aria-live="polite">
          {turns.length === 0 && (
            <div className="stack">
              <p className="muted">Ask in English, Urdu or Roman Urdu. The assistant only reads data. It cannot change records or send messages.</p>
              <div className="chips">{suggestions.map((s) => <button key={s} onClick={() => send(s)}>{s}</button>)}</div>
            </div>
          )}
          {turns.map((t, i) => (
            <div key={i} className={`bubble ${t.role}`} dir="auto">
              {t.text}
              {t.tools?.length > 0 && <div className="tools">Looked up: {[...new Set(t.tools)].join(', ').replace(/_/g, ' ')}</div>}
            </div>
          ))}
          {busy && <div className="bubble assistant muted">Looking that up…</div>}
        </div>
        <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Ali Khan ki fees kitni baqi hai?" aria-label="Message" dir="auto" />
          <button className="primary" disabled={busy || !text.trim()}>Send</button>
          {turns.length > 0 && <button type="button" onClick={reset}>New chat</button>}
        </form>
      </div>
    </div>
  );
}

export default function Assistant() {
  return (
    <div>
      <PageHead title="AI Assistant" sub="Read-only answers from your school's live data, in English, Urdu or Roman Urdu. The same assistant answers you on WhatsApp." />
      <Chat />
    </div>
  );
}
