import { useState } from 'react';
import { post, del, todayISO } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useFetch, useClasses, PageHead, ErrorBox, ClassPicker, Modal, Loading } from '../components/ui.jsx';

export default function Diary() {
  const { can } = useAuth();
  const classes = useClasses();
  const [date, setDate] = useState(todayISO());
  const { data, error, reload } = useFetch(`/diary?date=${date}`, [date]);
  const [form, setForm] = useState(null);
  const [err, setErr] = useState('');
  const cls = classes.find((c) => c._id === form?.classId);
  const save = async (e) => {
    e.preventDefault();
    try { await post('/diary', { ...form, date }); setForm(null); reload(); } catch (ex) { setErr(ex.message); }
  };
  return (
    <div>
      <PageHead title="Diary & homework" sub="Posts reach the parent app instantly. Optional WhatsApp copy. You see who has read it.">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        {can('diary.create') && <button className="primary" onClick={() => { setErr(''); setForm({ type: 'homework', text: '' }); }}>+ Post</button>}
      </PageHead>
      <ErrorBox error={error} />
      {!data ? <Loading /> : data.length === 0 ? <div className="card empty">Nothing posted for this day.</div> : (
        <div className="grid g2">
          {data.map((d) => (
            <div key={d._id} className="card">
              <div className="row between"><b>{d.classId?.name} {d.section} · {d.subject}</b><span className="badge">{d.type}</span></div>
              <p dir="auto" style={{ whiteSpace: 'pre-wrap' }}>{d.text}</p>
              <div className="row between small muted">
                <span>By {d.postedBy?.name} · Seen by {d.seenCount}/{d.families} families</span>
                {can('diary.delete') && <button className="sm danger" onClick={async () => { if (confirm('Delete this post?')) { await del(`/diary/${d._id}`); reload(); } }}>Delete</button>}
              </div>
            </div>
          ))}
        </div>
      )}
      {form && (
        <Modal title="Post to diary" onClose={() => setForm(null)}>
          <form className="stack" onSubmit={save}>
            <ErrorBox error={err} />
            <div className="row"><ClassPicker classes={classes} classId={form.classId} section={form.section} onChange={(c, s) => setForm({ ...form, classId: c, section: s })} /></div>
            <div className="row">
              <select value={form.subject || ''} onChange={(e) => setForm({ ...form, subject: e.target.value })}><option value="">Subject…</option>{(cls?.subjects || []).map((s) => <option key={s.name}>{s.name}</option>)}</select>
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}><option value="homework">Homework</option><option value="classwork">Classwork</option><option value="note">Note</option></select>
            </div>
            <textarea dir="auto" required placeholder="English or اردو" value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />
            <label className="check"><input type="checkbox" checked={!!form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.checked })} /> Also send on WhatsApp</label>
            <button className="primary" disabled={!form.classId}>Post</button>
          </form>
        </Modal>
      )}
    </div>
  );
}
