import { useEffect, useState } from 'react';
import { get, post, put, fmtDate } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useFetch, useClasses, PageHead, Tabs, DataTable, Modal, ErrorBox, Badge, ClassPicker, printNow } from '../components/ui.jsx';

function ExamForm({ classes, onClose, onSaved }) {
  const [v, setV] = useState({ name: '', term: '', startDate: '', endDate: '', classIds: classes.map((c) => c._id), maxMarks: 100 });
  const [err, setErr] = useState('');
  const toggle = (id) => setV((p) => ({ ...p, classIds: p.classIds.includes(id) ? p.classIds.filter((x) => x !== id) : [...p.classIds, id] }));
  const submit = async (e) => {
    e.preventDefault();
    try {
      await post('/exams', {
        name: v.name, term: v.term, startDate: v.startDate, endDate: v.endDate,
        classes: classes.filter((c) => v.classIds.includes(c._id)).map((c) => ({ classId: c._id, subjects: c.subjects.map((s) => ({ name: s.name, maxMarks: Number(v.maxMarks) })) })),
      });
      onSaved(); onClose();
    } catch (ex) { setErr(ex.message); }
  };
  return (
    <Modal title="Schedule exam" onClose={onClose} wide>
      <form className="stack" onSubmit={submit}>
        <ErrorBox error={err} />
        <div className="form-grid">
          <label className="field">Exam name<input required value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="Mid Term 2026" /></label>
          <label className="field">Term<input value={v.term} onChange={(e) => setV({ ...v, term: e.target.value })} /></label>
          <label className="field">Starts<input type="date" value={v.startDate} onChange={(e) => setV({ ...v, startDate: e.target.value })} /></label>
          <label className="field">Ends<input type="date" value={v.endDate} onChange={(e) => setV({ ...v, endDate: e.target.value })} /></label>
          <label className="field">Max marks per subject<input type="number" value={v.maxMarks} onChange={(e) => setV({ ...v, maxMarks: e.target.value })} /></label>
        </div>
        <div><b>Classes</b> <span className="muted small">(subjects come from each class)</span></div>
        <div className="row">{classes.map((c) => <label key={c._id} className="check"><input type="checkbox" checked={v.classIds.includes(c._id)} onChange={() => toggle(c._id)} />{c.name}</label>)}</div>
        <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" onClick={onClose}>Cancel</button><button className="primary">Create</button></div>
      </form>
    </Modal>
  );
}

function MarksEntry({ exams, classes }) {
  const [s, setS] = useState({ examId: exams[0]?._id || '', classId: '', section: '', subject: '' });
  const [sheet, setSheet] = useState(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const exam = exams.find((e) => e._id === s.examId);
  const examClasses = classes.filter((c) => exam?.classes.some((x) => (x.classId?._id || x.classId) === c._id));
  const subjects = exam?.classes.find((x) => (x.classId?._id || x.classId) === s.classId)?.subjects || [];
  useEffect(() => {
    setSheet(null); setMsg('');
    if (!s.examId || !s.classId || !s.subject) return;
    get(`/exams/${s.examId}/marks?classId=${s.classId}&section=${s.section}&subject=${encodeURIComponent(s.subject)}`).then(setSheet).catch((e) => setErr(e.message));
  }, [s]);
  const set = (id, k, val) => setSheet((p) => ({ ...p, students: p.students.map((x) => (x._id === id ? { ...x, [k]: val } : x)) }));
  const save = async () => {
    try {
      const r = await post(`/exams/${s.examId}/marks`, { classId: s.classId, section: s.section, subject: s.subject, maxMarks: sheet.maxMarks, entries: sheet.students.map((x) => ({ studentId: x._id, obtained: x.obtained, absent: x.absent })) });
      setMsg(`Saved.${r.edited ? ` ${r.edited} changed marks recorded in the audit log.` : ''}`); setErr('');
    } catch (e) { setErr(e.message); }
  };
  return (
    <div className="stack">
      <div className="row">
        <select value={s.examId} onChange={(e) => setS({ examId: e.target.value, classId: '', section: '', subject: '' })}>{exams.map((e) => <option key={e._id} value={e._id}>{e.name}</option>)}</select>
        <ClassPicker classes={examClasses} classId={s.classId} section={s.section} onChange={(c, sec) => setS({ ...s, classId: c, section: sec, subject: c === s.classId ? s.subject : '' })} />
        <select value={s.subject} onChange={(e) => setS({ ...s, subject: e.target.value })}><option value="">Subject…</option>{subjects.map((x) => <option key={x.name}>{x.name}</option>)}</select>
      </div>
      <ErrorBox error={err} />
      {msg && <div className="alert ok">{msg}</div>}
      {sheet && (
        <>
          <DataTable rows={sheet.students} columns={[
            { key: 'rollNo', label: 'Roll' }, { key: 'name', label: 'Student' },
            { key: 'o', label: `Marks / ${sheet.maxMarks}`, render: (r) => <input type="number" min="0" max={sheet.maxMarks} style={{ width: 90 }} disabled={r.absent} value={r.obtained} onChange={(e) => set(r._id, 'obtained', e.target.value)} aria-label={`Marks for ${r.name}`} /> },
            { key: 'a', label: 'Absent', render: (r) => <input type="checkbox" checked={r.absent} onChange={(e) => set(r._id, 'absent', e.target.checked)} aria-label={`${r.name} absent`} /> },
          ]} />
          <div><button className="primary" onClick={save}>Save marks</button></div>
        </>
      )}
    </div>
  );
}

function ReportCard({ r, data }) {
  return (
    <div className="doc page-break" style={{ marginBottom: 16 }}>
      <h2>{data.school.name}</h2>
      <div className="sub">{data.school.address} · Report card · {data.exam.name}</div>
      <div className="row between" style={{ marginBottom: 8 }}>
        <span><b>{r.name}</b> · Roll {r.rollNo} · Adm {r.admissionNo}</span>
        <span>{data.class} {r.section} · Guardian: {r.guardian}</span>
      </div>
      <table>
        <thead><tr><th>Subject</th><th>Max</th><th>Obtained</th><th>Grade</th><th>Result</th></tr></thead>
        <tbody>{r.subjects.map((s) => <tr key={s.subject}><td>{s.subject}</td><td>{s.max}</td><td>{s.obtained ?? '-'}</td><td>{s.grade}</td><td>{s.passed == null ? '' : s.passed ? 'Pass' : 'Fail'}</td></tr>)}</tbody>
        <tfoot><tr><th>Total</th><th>{r.max}</th><th>{r.obtained}</th><th>{r.grade}</th><th>{r.percent}% · Position {r.position} of {data.rows.length}</th></tr></tfoot>
      </table>
      <p><b>Remarks:</b> {r.remark || '________________________________'}</p>
      <div className="row between" style={{ marginTop: 30 }}><span>Class teacher ________</span><span>Principal ________</span><span>Parent ________</span></div>
    </div>
  );
}

function Results({ exams, classes }) {
  const { can } = useAuth();
  const [s, setS] = useState({ examId: exams.find((e) => e.published)?._id || exams[0]?._id || '', classId: '', section: '' });
  const [data, setData] = useState(null);
  const [view, setView] = useState('broadsheet');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const exam = exams.find((e) => e._id === s.examId);
  const examClasses = classes.filter((c) => exam?.classes.some((x) => (x.classId?._id || x.classId) === c._id));
  const load = () => s.examId && s.classId && get(`/exams/${s.examId}/results?classId=${s.classId}&section=${s.section}`).then(setData).catch((e) => setMsg(e.message));
  useEffect(() => { setData(null); load(); }, [s]); // eslint-disable-line react-hooks/exhaustive-deps

  const aiRemarks = async () => {
    setBusy(true); setMsg('');
    try { const r = await post('/ai/remarks', { examId: s.examId, classId: s.classId, section: s.section }); setMsg(`AI wrote ${r.count} remarks. Review and edit before printing.`); load(); } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  const publish = async () => {
    const notify = confirm('Publish results to the parent app.\n\nOK = also send each parent a WhatsApp summary. Cancel = publish without WhatsApp.');
    const r = await post(`/exams/${s.examId}/publish`, { notify });
    setMsg(`Published.${r.notified ? ` ${r.notified} WhatsApp messages queued.` : ''}`);
  };
  const editRemark = async (row) => {
    const text = prompt(`Remark for ${row.name}`, row.remark || '');
    if (text == null) return;
    await put(`/exams/${s.examId}/remarks/${row.studentId}`, { text }); load();
  };
  const subjects = data?.rows[0]?.subjects.map((x) => x.subject) || [];
  return (
    <div className="stack">
      <div className="row no-print">
        <select value={s.examId} onChange={(e) => setS({ examId: e.target.value, classId: '', section: '' })}>{exams.map((e) => <option key={e._id} value={e._id}>{e.name}{e.published ? ' (published)' : ''}</option>)}</select>
        <ClassPicker classes={examClasses} classId={s.classId} section={s.section} onChange={(c, sec) => setS({ ...s, classId: c, section: sec })} />
        {data && <>
          <Tabs value={view} onChange={setView} tabs={[['broadsheet', 'Broadsheet'], ['cards', 'Report cards']]} />
          {can('exams.publish') && <button disabled={busy} onClick={aiRemarks}>{busy ? 'Writing…' : '✨ AI remarks'}</button>}
          <button onClick={printNow}>Print</button>
          {can('exams.publish') && !exam?.published && <button className="primary" onClick={publish}>Publish</button>}
        </>}
      </div>
      {msg && <div className="alert info no-print">{msg}</div>}
      {data && view === 'broadsheet' && (
        <div className="table-wrap printable">
          <table>
            <thead><tr><th>Pos</th><th>Student</th>{subjects.map((x) => <th key={x} className="num">{x}</th>)}<th className="num">Total</th><th className="num">%</th><th>Grade</th><th>Result</th><th className="no-print">Remark</th></tr></thead>
            <tbody>{data.rows.map((r) => (
              <tr key={r.studentId}>
                <td>{r.position}</td><td><b>{r.name}</b></td>
                {r.subjects.map((x) => <td key={x.subject} className="num" style={x.passed === false ? { color: 'var(--bad)', fontWeight: 700 } : undefined}>{x.obtained ?? '-'}</td>)}
                <td className="num">{r.obtained}/{r.max}</td><td className="num">{r.percent}</td><td>{r.grade}</td><td><Badge>{r.status}</Badge></td>
                <td className="no-print small" style={{ maxWidth: 260 }}>{r.remark} {can('exams.marks') && <button className="sm ghost" onClick={() => editRemark(r)}>✎</button>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {data && view === 'cards' && <div className="printable">{data.rows.map((r) => <ReportCard key={r.studentId} r={r} data={data} />)}</div>}
    </div>
  );
}

export default function Exams() {
  const { can } = useAuth();
  const classes = useClasses();
  const { data: exams, error, reload } = useFetch('/exams');
  const [tab, setTab] = useState('list');
  const [form, setForm] = useState(false);
  return (
    <div>
      <PageHead title="Exams & results" sub="Schedule exams, enter marks from any phone, auto grades & positions, print report cards.">
        {can('exams.create') && <button className="primary" onClick={() => setForm(true)}>+ Exam</button>}
      </PageHead>
      <ErrorBox error={error} />
      <Tabs value={tab} onChange={setTab} tabs={[['list', 'Exams'], ['marks', 'Marks entry'], ['results', 'Results & report cards']]} />
      {exams && tab === 'list' && (
        <DataTable rows={exams} columns={[
          { key: 'name', label: 'Exam', render: (r) => <b>{r.name}</b> }, { key: 'term', label: 'Term' },
          { key: 'startDate', label: 'Dates', render: (r) => `${fmtDate(r.startDate)} – ${fmtDate(r.endDate)}` },
          { key: 'classes', label: 'Classes', render: (r) => r.classes.map((c) => c.classId?.name).join(', ') },
          { key: 'published', label: 'Status', render: (r) => <Badge tone={r.published ? 'good' : 'warn'}>{r.published ? 'published' : 'draft'}</Badge> },
        ]} />
      )}
      {exams && tab === 'marks' && (exams.length ? <MarksEntry exams={exams} classes={classes} /> : <p className="muted">Create an exam first.</p>)}
      {exams && tab === 'results' && (exams.length ? <Results exams={exams} classes={classes} /> : <p className="muted">Create an exam first.</p>)}
      {form && <ExamForm classes={classes} onClose={() => setForm(false)} onSaved={reload} />}
    </div>
  );
}
