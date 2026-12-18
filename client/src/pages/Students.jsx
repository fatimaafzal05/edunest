import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { get, post, put, downloadCSV, fmtDate, rs } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useFetch, useClasses, PageHead, DataTable, Modal, ErrorBox, Badge, ClassPicker, Field, printNow, Tabs } from '../components/ui.jsx';

// QR is generated locally in the browser (no third-party image service sees student data).
function QrToken({ token }) {
  const [src, setSrc] = useState('');
  useEffect(() => { QRCode.toDataURL(token, { margin: 1, width: 120 }).then(setSrc); }, [token]);
  return <div><img src={src} alt="Attendance QR" width="96" height="96" /><div style={{ fontFamily: 'monospace', fontSize: 10 }}>{token}</div></div>;
}

function StudentForm({ initial, classes, onClose, onSaved }) {
  const [v, setV] = useState(initial._id ? { ...initial, classId: initial.classId?._id || initial.classId, familyId: initial.familyId?._id || initial.familyId } : { familyMode: 'new', family: {} });
  const [famQ, setFamQ] = useState('');
  const [fams, setFams] = useState([]);
  const [err, setErr] = useState('');
  const set = (k, val) => setV((p) => ({ ...p, [k]: val }));
  const setFam = (k, val) => setV((p) => ({ ...p, family: { ...p.family, [k]: val } }));
  const cls = classes.find((c) => c._id === v.classId);
  const search = async (q) => { setFamQ(q); setFams(q.length > 1 ? await get(`/families?q=${encodeURIComponent(q)}`) : []); };
  const submit = async (e) => {
    e.preventDefault(); setErr('');
    try {
      const body = { ...v };
      if (body.familyMode === 'existing') delete body.family;
      if (body.familyMode === 'new') delete body.familyId;
      delete body.familyMode; delete body.siblings;
      if (v._id) await put(`/students/${v._id}`, body); else await post('/students', body);
      onSaved(); onClose();
    } catch (ex) { setErr(ex.message); }
  };
  return (
    <Modal title={v._id ? `Edit ${v.name}` : 'New admission'} onClose={onClose} wide>
      <form onSubmit={submit} className="stack">
        <ErrorBox error={err} />
        <div className="form-grid">
          <Field f={{ name: 'name', label: 'Student name', required: true }} value={v.name} onChange={set} />
          <Field f={{ name: 'gender', label: 'Gender', type: 'select', options: [['Male', 'Male'], ['Female', 'Female']] }} value={v.gender} onChange={set} />
          <Field f={{ name: 'classId', label: 'Class', type: 'select', required: true, options: classes.map((c) => [c._id, c.name]) }} value={v.classId} onChange={set} />
          <Field f={{ name: 'section', label: 'Section', type: 'select', options: (cls?.sections || []).map((s) => [s.name, s.name]) }} value={v.section} onChange={set} />
          <Field f={{ name: 'rollNo', label: 'Roll no' }} value={v.rollNo} onChange={set} />
          <Field f={{ name: 'dob', label: 'Date of birth', type: 'date' }} value={v.dob} onChange={set} />
          <Field f={{ name: 'bForm', label: 'B-Form no' }} value={v.bForm} onChange={set} />
          <Field f={{ name: 'monthlyFee', label: `Monthly fee (blank = class fee ${cls ? rs(cls.monthlyFee) : ''})`, type: 'number' }} value={v.monthlyFee} onChange={set} />
          <Field f={{ name: 'discountPercent', label: 'Discount %', type: 'number' }} value={v.discountPercent} onChange={set} />
          <Field f={{ name: 'discountReason', label: 'Discount reason' }} value={v.discountReason} onChange={set} />
          <Field f={{ name: 'previousSchool', label: 'Previous school' }} value={v.previousSchool} onChange={set} />
          <Field f={{ name: 'bloodGroup', label: 'Blood group' }} value={v.bloodGroup} onChange={set} />
        </div>
        {!v._id && (
          <div className="card flat stack">
            <div className="row"><b>Family</b>
              <label className="check"><input type="radio" checked={v.familyMode === 'new'} onChange={() => set('familyMode', 'new')} /> New guardian</label>
              <label className="check"><input type="radio" checked={v.familyMode === 'existing'} onChange={() => set('familyMode', 'existing')} /> Sibling of existing family</label>
            </div>
            {v.familyMode === 'new' ? (
              <div className="form-grid">
                <Field f={{ name: 'guardianName', label: 'Guardian name', required: true }} value={v.family.guardianName} onChange={setFam} />
                <Field f={{ name: 'cnic', label: 'Guardian CNIC (parent app login)' }} value={v.family.cnic} onChange={setFam} />
                <Field f={{ name: 'phone', label: 'Phone' }} value={v.family.phone} onChange={setFam} />
                <Field f={{ name: 'whatsapp', label: 'WhatsApp (alerts)' }} value={v.family.whatsapp} onChange={setFam} />
                <Field f={{ name: 'address', label: 'Address', full: true }} value={v.family.address} onChange={setFam} />
              </div>
            ) : (
              <div className="stack">
                <input placeholder="Search guardian name, CNIC or phone" value={famQ} onChange={(e) => search(e.target.value)} />
                {fams.map((f) => (
                  <label key={f._id} className="check"><input type="radio" name="fam" checked={v.familyId === f._id} onChange={() => set('familyId', f._id)} />
                    {f.guardianName} · {f.phone} · {f.children.map((c) => c.name).join(', ')}</label>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" onClick={onClose}>Cancel</button><button className="primary">Save</button></div>
      </form>
    </Modal>
  );
}

function Profile({ id, onClose, onEdit, reload }) {
  const { data: s, reload: re } = useFetch(`/students/${id}`);
  const [tab, setTab] = useState('info');
  const [leave, setLeave] = useState({ reason: '', conduct: 'Good', status: 'withdrawn' });
  const { can } = useAuth();
  if (!s) return null;
  const withdraw = async () => {
    if (!confirm(`Mark ${s.name} as ${leave.status}?`)) return;
    await post(`/students/${s._id}/withdraw`, leave); re(); reload();
  };
  return (
    <Modal title={s.name} onClose={onClose} wide>
      <Tabs value={tab} onChange={setTab} tabs={[['info', 'Profile'], ['card', 'ID card'], ['cert', 'Certificates']]} />
      {tab === 'info' && (
        <div className="grid g2">
          <div className="stack">
            <div><span className="muted">Admission no</span><br /><b>{s.admissionNo}</b></div>
            <div><span className="muted">Class</span><br /><b>{s.classId?.name} {s.section}</b> · Roll {s.rollNo}</div>
            <div><span className="muted">Status</span><br /><Badge>{s.status}</Badge></div>
            <div><span className="muted">Admitted</span><br />{fmtDate(s.admissionDate)}</div>
            <div><span className="muted">Discount</span><br />{s.discountPercent || 0}% {s.discountReason}</div>
          </div>
          <div className="stack">
            <div><span className="muted">Guardian</span><br /><b>{s.familyId?.guardianName}</b> ({s.familyId?.relation})</div>
            <div><span className="muted">Phone / CNIC</span><br />{s.familyId?.phone} · {s.familyId?.cnic}</div>
            <div><span className="muted">Family balance</span><br /><b>{rs(s.familyId?.balance)}</b></div>
            <div><span className="muted">Siblings</span><br />{s.siblings.length ? s.siblings.map((x) => `${x.name} (${x.classId?.name})`).join(', ') : 'None'}</div>
          </div>
          <div className="row full">{can('students.edit') && <button onClick={() => onEdit(s)}>Edit</button>}</div>
        </div>
      )}
      {tab === 'card' && (
        <div className="stack">
          <div className="printable" style={{ width: 340, border: '2px solid var(--brand)', borderRadius: 12, padding: 14 }}>
            <div style={{ background: 'var(--brand)', color: '#fff', margin: -14, marginBottom: 10, padding: '8px 14px', borderRadius: '10px 10px 0 0', fontWeight: 800 }}>STUDENT ID CARD</div>
            <b style={{ fontSize: 17 }}>{s.name}</b><br />
            {s.classId?.name} {s.section} · Adm {s.admissionNo}<br />
            Guardian: {s.familyId?.guardianName}<br />Phone: {s.familyId?.phone}<br />
            <div style={{ marginTop: 8 }}><QrToken token={s.qrToken} /></div>
            <div className="small muted">Scan at the gate with the attendance scanner (camera or USB barcode reader).</div>
          </div>
          <button className="no-print" onClick={printNow}>Print ID card</button>
        </div>
      )}
      {tab === 'cert' && (
        <div className="stack">
          {s.status === 'active' && can('students.edit') && (
            <div className="card flat row">
              <select value={leave.status} onChange={(e) => setLeave({ ...leave, status: e.target.value })}><option value="withdrawn">Withdraw</option><option value="alumni">Graduate (alumni)</option></select>
              <input placeholder="Reason" value={leave.reason} onChange={(e) => setLeave({ ...leave, reason: e.target.value })} />
              <input placeholder="Conduct" value={leave.conduct} onChange={(e) => setLeave({ ...leave, conduct: e.target.value })} />
              <button className="danger" onClick={withdraw}>Confirm</button>
            </div>
          )}
          <div className="doc printable">
            <h2>{s.status === 'active' ? 'CHARACTER CERTIFICATE' : 'SCHOOL LEAVING CERTIFICATE'}</h2>
            <div className="sub">Admission no {s.admissionNo}</div>
            <p>This is to certify that <b>{s.name}</b>, {s.gender === 'Female' ? 'daughter' : 'son'} of <b>{s.familyId?.guardianName}</b>, was a bona fide student of this school
              from {fmtDate(s.admissionDate)}{s.leftOn ? ` to ${fmtDate(s.leftOn)}` : ' till date'}, studying in <b>{s.classId?.name}</b>.
              {s.dob && <> Date of birth as per school record: {fmtDate(s.dob)}.</>}</p>
            <p>Conduct during the stay: <b>{s.conduct || 'Good'}</b>. {s.leavingReason && <>Reason for leaving: {s.leavingReason}.</>}</p>
            <p>We wish {s.gender === 'Female' ? 'her' : 'him'} success in the future.</p>
            <br /><br /><div className="row between"><span>Date: {fmtDate(new Date())}</span><span>Principal ____________</span></div>
          </div>
          <button className="no-print" onClick={printNow}>Print certificate</button>
        </div>
      )}
    </Modal>
  );
}

function Promote({ classes, onClose, onDone }) {
  const [v, setV] = useState({});
  const [msg, setMsg] = useState('');
  const go = async () => {
    try {
      const r = await post('/students/promote', v);
      setMsg(`${r.promoted} students moved.`); onDone();
    } catch (e) { setMsg(e.message); }
  };
  return (
    <Modal title="Bulk promotion" onClose={onClose}>
      <div className="stack">
        <p className="muted">Move a whole class to the next one at session end. Family dues carry forward automatically.</p>
        <div className="row"><b>From</b><ClassPicker classes={classes} classId={v.fromClassId} section={v.section} onChange={(c, s) => setV({ ...v, fromClassId: c, section: s })} /></div>
        <label className="check"><input type="checkbox" checked={!!v.graduate} onChange={(e) => setV({ ...v, graduate: e.target.checked })} /> Graduate (move to alumni)</label>
        {!v.graduate && <div className="row"><b>To</b><ClassPicker classes={classes} classId={v.toClassId} section={v.toSection} onChange={(c, s) => setV({ ...v, toClassId: c, toSection: s })} /></div>}
        {msg && <div className="alert info">{msg}</div>}
        <button className="primary" disabled={!v.fromClassId || (!v.graduate && !v.toClassId)} onClick={go}>Promote</button>
      </div>
    </Modal>
  );
}

function Import({ onClose, onDone }) {
  const [text, setText] = useState('name,className,section,guardianName,cnic,phone,monthlyFee,gender\n');
  const [res, setRes] = useState(null);
  const parse = () => {
    const lines = text.trim().split(/\r?\n/).filter(Boolean);
    const head = lines.shift().split(',').map((h) => h.trim());
    return lines.map((l) => Object.fromEntries(l.split(',').map((c, i) => [head[i], c.trim()])));
  };
  const go = async () => { setRes(await post('/students/import', { rows: parse() })); onDone(); };
  const file = (e) => { const f = e.target.files[0]; if (f) f.text().then(setText); };
  return (
    <Modal title="Import students from Excel / CSV" onClose={onClose} wide>
      <div className="stack">
        <p className="muted">Save your Excel sheet as CSV with these columns, or paste rows below. Families are matched by CNIC, classes are created if missing.</p>
        <input type="file" accept=".csv,text/csv" onChange={file} />
        <textarea style={{ minHeight: 200, fontFamily: 'monospace' }} value={text} onChange={(e) => setText(e.target.value)} />
        {res && <div className={`alert ${res.errors.length ? '' : 'ok'}`}>Imported {res.created}. {res.errors.map((e) => `Row ${e.row}: ${e.error}`).join(' · ')}</div>}
        <button className="primary" onClick={go}>Import {parse().length} rows</button>
      </div>
    </Modal>
  );
}

export default function Students() {
  const { can } = useAuth();
  const classes = useClasses();
  const [f, setF] = useState({ status: 'active' });
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const { data, error, reload } = useFetch(`/students?${qs}`, [qs]);
  const [form, setForm] = useState(null);
  const [profile, setProfile] = useState(null);
  const [modal, setModal] = useState(null);
  return (
    <div>
      <PageHead title="Students" sub={data ? `${data.length} shown` : ''}>
        {can('students.promote') && <button onClick={() => setModal('promote')}>Promote</button>}
        {can('students.create') && <button onClick={() => setModal('import')}>Import</button>}
        {can('reports.export') && <button onClick={() => downloadCSV(`/students?${qs}`, 'students.csv')}>Export CSV</button>}
        {can('students.create') && <button className="primary" onClick={() => setForm({})}>+ New admission</button>}
      </PageHead>
      <div className="row" style={{ marginBottom: 12 }}>
        <input placeholder="Name, admission or roll no" value={f.q || ''} onChange={(e) => setF({ ...f, q: e.target.value })} />
        <ClassPicker classes={classes} classId={f.classId} section={f.section} onChange={(c, s) => setF({ ...f, classId: c, section: s })} />
        <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} aria-label="Status">
          <option value="active">Active</option><option value="withdrawn">Withdrawn</option><option value="alumni">Alumni</option><option value="all">All</option>
        </select>
      </div>
      <ErrorBox error={error} />
      <DataTable rows={data} onRow={(r) => setProfile(r._id)} columns={[
        { key: 'admissionNo', label: 'Adm no' },
        { key: 'name', label: 'Name', render: (r) => <b>{r.name}</b> },
        { key: 'class', label: 'Class', render: (r) => `${r.classId?.name || ''} ${r.section || ''}` },
        { key: 'rollNo', label: 'Roll' },
        { key: 'guardian', label: 'Guardian', render: (r) => r.familyId?.guardianName },
        { key: 'phone', label: 'Phone', render: (r) => r.familyId?.phone },
        { key: 'balance', label: 'Family due', num: true, render: (r) => (r.familyId?.balance ? rs(r.familyId.balance) : '') },
        { key: 'status', label: 'Status', render: (r) => <Badge>{r.status}</Badge> },
      ]} />
      {form && <StudentForm initial={form} classes={classes} onClose={() => setForm(null)} onSaved={reload} />}
      {profile && <Profile id={profile} onClose={() => setProfile(null)} reload={reload} onEdit={(s) => { setProfile(null); setForm(s); }} />}
      {modal === 'promote' && <Promote classes={classes} onClose={() => setModal(null)} onDone={reload} />}
      {modal === 'import' && <Import onClose={() => setModal(null)} onDone={reload} />}
    </div>
  );
}
