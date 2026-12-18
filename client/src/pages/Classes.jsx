import { useState } from 'react';
import { post, put, rs } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useFetch, PageHead, DataTable, Modal, ErrorBox, Field } from '../components/ui.jsx';

function ClassForm({ initial, staff, onClose, onSaved }) {
  const [v, setV] = useState({
    level: 'Primary', sections: [{ name: 'A' }], subjects: [], ...initial,
  });
  const [err, setErr] = useState('');
  const set = (k, val) => setV((p) => ({ ...p, [k]: val }));
  const setList = (key, i, k, val) => setV((p) => ({ ...p, [key]: p[key].map((x, j) => (j === i ? { ...x, [k]: val } : x)) }));
  const clean = (arr) => arr.filter((x) => x.name).map((x) => ({ ...x, teacherId: x.teacherId?._id || x.teacherId || undefined }));
  const submit = async (e) => {
    e.preventDefault();
    try {
      const body = { ...v, sections: clean(v.sections), subjects: clean(v.subjects) };
      if (v._id) await put(`/classes/${v._id}`, body); else await post('/classes', body);
      onSaved(); onClose();
    } catch (ex) { setErr(ex.message); }
  };
  const teacherSel = (key, i, x) => (
    <select value={x.teacherId?._id || x.teacherId || ''} onChange={(e) => setList(key, i, 'teacherId', e.target.value)}>
      <option value="">Teacher…</option>{staff.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
    </select>
  );
  return (
    <Modal title={v._id ? `Edit ${v.name}` : 'New class'} onClose={onClose} wide>
      <form onSubmit={submit} className="stack">
        <ErrorBox error={err} />
        <div className="form-grid">
          <Field f={{ name: 'name', label: 'Class name', required: true }} value={v.name} onChange={set} />
          <Field f={{ name: 'level', label: 'Level', type: 'select', options: ['Montessori', 'Primary', 'Middle', 'Matric', 'O Level', 'A Level', 'Other'].map((x) => [x, x]) }} value={v.level} onChange={set} />
          <Field f={{ name: 'monthlyFee', label: 'Monthly fee', type: 'number' }} value={v.monthlyFee} onChange={set} />
          <Field f={{ name: 'admissionFee', label: 'Admission fee', type: 'number' }} value={v.admissionFee} onChange={set} />
          <Field f={{ name: 'order', label: 'Sort order', type: 'number' }} value={v.order} onChange={set} />
        </div>
        <div className="grid g2">
          <div className="stack">
            <b>Sections & class teachers</b>
            {v.sections.map((x, i) => <div className="row" key={i}><input style={{ width: 70 }} value={x.name} onChange={(e) => setList('sections', i, 'name', e.target.value)} placeholder="A" />{teacherSel('sections', i, x)}<input style={{ width: 80 }} placeholder="Room" value={x.room || ''} onChange={(e) => setList('sections', i, 'room', e.target.value)} /></div>)}
            <button type="button" className="sm" onClick={() => set('sections', [...v.sections, { name: '' }])}>+ Section</button>
          </div>
          <div className="stack">
            <b>Subjects & subject teachers</b>
            {v.subjects.map((x, i) => <div className="row" key={i}><input value={x.name} onChange={(e) => setList('subjects', i, 'name', e.target.value)} placeholder="Subject" />{teacherSel('subjects', i, x)}</div>)}
            <button type="button" className="sm" onClick={() => set('subjects', [...v.subjects, { name: '' }])}>+ Subject</button>
          </div>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" onClick={onClose}>Cancel</button><button className="primary">Save</button></div>
      </form>
    </Modal>
  );
}

export default function Classes() {
  const { can } = useAuth();
  const { data, error, reload } = useFetch('/classes');
  const { data: staff } = useFetch(can('staff.view') ? '/hr/staff?status=active' : null);
  const { data: students } = useFetch('/students');
  const [edit, setEdit] = useState(null);
  const count = (c, sec) => (students || []).filter((s) => s.classId?._id === c._id && (!sec || s.section === sec)).length;
  return (
    <div>
      <PageHead title="Classes & sections" sub="Montessori, Primary, Matric, O/A Levels: sections, subjects, teachers and fees.">
        {can('classes.create') && <button className="primary" onClick={() => setEdit({})}>+ Class</button>}
      </PageHead>
      <ErrorBox error={error} />
      <DataTable rows={data} columns={[
        { key: 'name', label: 'Class', render: (r) => <b>{r.name}</b> }, { key: 'level', label: 'Level' },
        { key: 'sections', label: 'Sections (students · teacher)', render: (r) => r.sections.map((s) => `${s.name} (${count(r, s.name)} · ${s.teacherId?.name || '—'})`).join(', ') },
        { key: 'subjects', label: 'Subjects', render: (r) => r.subjects.map((s) => s.name).join(', ') },
        { key: 'enrolled', label: 'Enrolled', num: true, render: (r) => count(r) },
        { key: 'monthlyFee', label: 'Monthly fee', num: true, render: (r) => rs(r.monthlyFee) },
        { key: 'a', label: '', render: (r) => can('classes.edit') && <button className="sm" onClick={() => setEdit(r)}>Edit</button> },
      ]} />
      {edit && <ClassForm initial={edit} staff={staff || []} onClose={() => setEdit(null)} onSaved={reload} />}
    </div>
  );
}
