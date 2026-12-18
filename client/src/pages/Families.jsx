import { useState } from 'react';
import { rs, fmtDate, monthLabel } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useFetch, PageHead, DataTable, Modal, ErrorBox, Badge, FormModal } from '../components/ui.jsx';
import { post, put } from '../api.js';

const FIELDS = [
  { name: 'guardianName', label: 'Guardian name', required: true },
  { name: 'relation', label: 'Relation', type: 'select', options: [['Father', 'Father'], ['Mother', 'Mother'], ['Guardian', 'Guardian']] },
  { name: 'cnic', label: 'CNIC' }, { name: 'phone', label: 'Phone' }, { name: 'whatsapp', label: 'WhatsApp' },
  { name: 'email', label: 'Email' }, { name: 'occupation', label: 'Occupation' }, { name: 'address', label: 'Address', full: true },
];

function Ledger({ id, onClose }) {
  const { data: f } = useFetch(`/families/${id}`);
  if (!f) return null;
  return (
    <Modal title={`${f.guardianName} · ${f.familyNo || ''}`} onClose={onClose} wide>
      <div className="grid g3" style={{ marginBottom: 14 }}>
        <div className="stat"><div className="label">Outstanding</div><div className="value">{rs(f.outstanding)}</div></div>
        <div className="stat"><div className="label">Children</div><div className="value">{f.children.filter((c) => c.status === 'active').length}</div><div className="sub">{f.children.map((c) => `${c.name} (${c.classId?.name})`).join(', ')}</div></div>
        <div className="stat"><div className="label">Contact</div><div className="sub">{f.phone}<br />CNIC {f.cnic}</div></div>
      </div>
      <h3>Challans</h3>
      <DataTable rows={f.challans} columns={[
        { key: 'month', label: 'Month', render: (r) => monthLabel(r.month) }, { key: 'challanNo', label: 'Challan' },
        { key: 'total', label: 'Total', num: true, render: (r) => rs(r.total) }, { key: 'paid', label: 'Paid', num: true, render: (r) => rs(r.paid) },
        { key: 'status', label: 'Status', render: (r) => <Badge>{r.status}</Badge> },
      ]} />
      <h3 style={{ marginTop: 16 }}>Payments</h3>
      <DataTable rows={f.payments} columns={[
        { key: 'date', label: 'Date', render: (r) => fmtDate(r.date) }, { key: 'receiptNo', label: 'Receipt' }, { key: 'method', label: 'Method' },
        { key: 'amount', label: 'Amount', num: true, render: (r) => rs(r.amount) }, { key: 'status', label: '', render: (r) => <Badge>{r.status}</Badge> },
      ]} />
    </Modal>
  );
}

export default function Families() {
  const { can } = useAuth();
  const [q, setQ] = useState('');
  const [owing, setOwing] = useState(false);
  const { data, error, reload } = useFetch(`/families?q=${encodeURIComponent(q)}${owing ? '&owing=1' : ''}`, [q, owing]);
  const [open, setOpen] = useState(null);
  const [edit, setEdit] = useState(null);
  const save = async (v) => { if (v._id) await put(`/families/${v._id}`, v); else await post('/families', v); reload(); };
  return (
    <div>
      <PageHead title="Families" sub="One ledger per guardian: siblings share challans and payments.">
        <input placeholder="Name, CNIC, phone" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="check"><input type="checkbox" checked={owing} onChange={(e) => setOwing(e.target.checked)} /> Owing only</label>
        {can('families.create') && <button className="primary" onClick={() => setEdit({})}>+ Family</button>}
      </PageHead>
      <ErrorBox error={error} />
      <DataTable rows={data} onRow={(r) => setOpen(r._id)} columns={[
        { key: 'familyNo', label: 'No' },
        { key: 'guardianName', label: 'Guardian', render: (r) => <b>{r.guardianName}</b> },
        { key: 'phone', label: 'Phone' }, { key: 'cnic', label: 'CNIC' },
        { key: 'children', label: 'Children', render: (r) => r.children.map((c) => `${c.name} (${c.classId?.name || ''})`).join(', ') },
        { key: 'balance', label: 'Due', num: true, render: (r) => (r.balance ? <b>{rs(r.balance)}</b> : <span className="muted">0</span>) },
        { key: 'act', label: '', render: (r) => can('families.edit') && <button className="sm" onClick={(e) => { e.stopPropagation(); setEdit(r); }}>Edit</button> },
      ]} />
      {open && <Ledger id={open} onClose={() => setOpen(null)} />}
      {edit && <FormModal title={edit._id ? 'Edit family' : 'New family'} fields={FIELDS} initial={edit} onSubmit={save} onClose={() => setEdit(null)} />}
    </div>
  );
}
