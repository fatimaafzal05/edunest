import { useState } from 'react';
import { post, fmtDate } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useFetch, PageHead, ErrorBox, Badge, Loading } from '../components/ui.jsx';

export default function Helpdesk() {
  const { can } = useAuth();
  const [status, setStatus] = useState('open');
  const { data, error, reload } = useFetch(`/threads?status=${status}`, [status]);
  const { data: users } = useFetch(can('helpdesk.assign') && can('settings.users') ? '/school/users' : null);
  const [openId, setOpenId] = useState(null);
  const [text, setText] = useState('');
  const t = data?.find((x) => x._id === openId);
  const reply = async (close) => {
    await post(`/threads/${openId}/reply`, { text, close }); setText(''); reload();
  };
  const assign = async (userId) => { await post(`/threads/${openId}/assign`, { userId }); reload(); };
  return (
    <div>
      <PageHead title="Parent helpdesk" sub="Parent-teacher messages in one place. Teacher numbers stay private and every reply is logged. WhatsApp messages the AI can't handle land here too.">
        <select value={status} onChange={(e) => setStatus(e.target.value)}><option value="open">Open</option><option value="closed">Closed</option></select>
      </PageHead>
      <ErrorBox error={error} />
      {!data ? <Loading /> : (
        <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,2fr)' }}>
          <div className="card stack" style={{ padding: 8 }}>
            {data.length === 0 && <p className="muted" style={{ padding: 8 }}>No {status} threads.</p>}
            {data.map((x) => (
              <button key={x._id} onClick={() => setOpenId(x._id)} style={{ justifyContent: 'space-between', textAlign: 'left', background: x._id === openId ? 'var(--brand-soft)' : undefined }}>
                <span><b>{x.familyId?.guardianName}</b><br /><span className="small muted">{x.studentId?.name} · {x.subject}</span></span>
                <span className="small muted">{fmtDate(x.lastMessageAt)}</span>
              </button>
            ))}
          </div>
          <div className="card stack">
            {!t ? <p className="muted">Select a conversation.</p> : (
              <>
                <div className="row between">
                  <h3>{t.subject} <Badge>{t.status}</Badge></h3>
                  {users && (
                    <select value={t.assignedTo?._id || ''} onChange={(e) => assign(e.target.value)} aria-label="Assign to">
                      <option value="">Unassigned</option>{users.map((u) => <option key={u._id} value={u._id}>{u.name} ({u.role})</option>)}
                    </select>
                  )}
                </div>
                <div className="chat-log" style={{ borderRadius: 8, maxHeight: 420 }}>
                  {t.messages.map((m, i) => <div key={i} className={`bubble ${m.from === 'parent' ? 'assistant' : 'user'}`} dir="auto">{m.text}<div className="tools" style={m.from === 'parent' ? undefined : { color: '#d6e9e6' }}>{m.name} · {new Date(m.at).toLocaleString()}</div></div>)}
                </div>
                {can('helpdesk.reply') && (
                  <>
                    <textarea dir="auto" value={text} onChange={(e) => setText(e.target.value)} placeholder="Reply to the parent" />
                    <div className="row"><button className="primary" disabled={!text.trim()} onClick={() => reply(false)}>Send</button><button disabled={!text.trim()} onClick={() => reply(true)}>Send & close</button></div>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
