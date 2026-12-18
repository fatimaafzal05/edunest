import { useState } from 'react';
import { post, del, fmtDate } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useFetch, useClasses, PageHead, Modal, ErrorBox, Loading } from '../components/ui.jsx';

export default function Announcements() {
  const { can } = useAuth();
  const classes = useClasses();
  const { data, error, reload } = useFetch('/announcements');
  const { data: ai } = useFetch('/ai/status');
  const [form, setForm] = useState(null);
  const [err, setErr] = useState('');
  const [points, setPoints] = useState('');
  const [drafting, setDrafting] = useState(false);

  const draft = async () => {
    setDrafting(true); setErr('');
    try {
      const r = await post('/ai/draft-circular', { points, audience: form.audience === 'staff' ? 'staff' : 'parents' });
      setForm((f) => ({ ...f, title: r.title, body: r.english, bodyUrdu: r.urdu }));
    } catch (e) { setErr(e.message); } finally { setDrafting(false); }
  };
  const send = async (e) => {
    e.preventDefault(); setErr('');
    const outbound = form.channels.filter((c) => c !== 'app');
    if (outbound.length && !confirm(`This will message every recipient on ${outbound.join(' and ')}. Continue?`)) return;
    try { await post('/announcements', form); setForm(null); reload(); } catch (ex) { setErr(ex.message); }
  };
  const toggleCh = (c) => setForm((f) => ({ ...f, channels: f.channels.includes(c) ? f.channels.filter((x) => x !== c) : [...f.channels, c] }));

  return (
    <div>
      <PageHead title="Circulars & announcements" sub="Parent app, WhatsApp (school's own number) and SMS, in English and Urdu.">
        {can('announcements.create') && <button className="primary" onClick={() => { setPoints(''); setErr(''); setForm({ audience: 'all_parents', channels: ['app'], classIds: [], title: '', body: '', bodyUrdu: '' }); }}>+ New circular</button>}
      </PageHead>
      <ErrorBox error={error} />
      {!data ? <Loading /> : (
        <div className="stack">
          {data.length === 0 && <div className="card empty">No circulars yet.</div>}
          {data.map((a) => (
            <div className="card" key={a._id}>
              <div className="row between"><h3>{a.title}</h3><span className="small muted">{fmtDate(a.createdAt)} · {a.audience.replace('_', ' ')} · {a.channels.join(', ')}{a.sentCount ? ` · ${a.sentCount} sent` : ''}</span></div>
              <p style={{ whiteSpace: 'pre-wrap' }}>{a.body}</p>
              {a.bodyUrdu && <p className="urdu">{a.bodyUrdu}</p>}
              {can('announcements.create') && <button className="sm danger" onClick={async () => { if (confirm('Remove from the app?')) { await del(`/announcements/${a._id}`); reload(); } }}>Remove</button>}
            </div>
          ))}
        </div>
      )}
      {form && (
        <Modal title="New circular" onClose={() => setForm(null)} wide>
          <form className="stack" onSubmit={send}>
            <ErrorBox error={err} />
            {ai?.enabled && (
              <div className="card flat stack">
                <b>✨ Draft with AI</b>
                <textarea placeholder="Write the points, e.g. 'school closed Monday due to rain, online classes on WhatsApp, fee due date extended to 15th'" value={points} onChange={(e) => setPoints(e.target.value)} style={{ minHeight: 60 }} />
                <div><button type="button" disabled={!points.trim() || drafting} onClick={draft}>{drafting ? 'Drafting…' : 'Draft English + Urdu'}</button></div>
              </div>
            )}
            <label className="field">Title<input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
            <label className="field">Message (English)<textarea required value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></label>
            <label className="field">Message (Urdu, optional)<textarea className="urdu" value={form.bodyUrdu} onChange={(e) => setForm({ ...form, bodyUrdu: e.target.value })} /></label>
            <div className="row">
              <b>To</b>
              <select value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })}>
                <option value="all_parents">All parents</option><option value="class">Parents of selected classes</option><option value="staff">Staff</option><option value="everyone">Everyone</option>
              </select>
              {form.audience === 'class' && classes.map((c) => <label key={c._id} className="check"><input type="checkbox" checked={form.classIds.includes(c._id)} onChange={(e) => setForm({ ...form, classIds: e.target.checked ? [...form.classIds, c._id] : form.classIds.filter((x) => x !== c._id) })} />{c.name}</label>)}
            </div>
            <div className="row"><b>Channels</b>
              {[['app', 'Parent app'], ['whatsapp', 'WhatsApp'], ['sms', 'SMS']].map(([k, l]) => <label key={k} className="check"><input type="checkbox" checked={form.channels.includes(k)} disabled={k !== 'app' && !can('announcements.send')} onChange={() => toggleCh(k)} />{l}</label>)}
            </div>
            <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" onClick={() => setForm(null)}>Cancel</button><button className="primary">Publish</button></div>
          </form>
        </Modal>
      )}
    </div>
  );
}
