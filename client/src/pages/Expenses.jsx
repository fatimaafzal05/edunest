import { useState } from 'react';
import { post, del, rs, fmtDate, todayISO, thisMonth } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useFetch, PageHead, DataTable, FormModal, ErrorBox, Badge, Stat } from '../components/ui.jsx';

const CATEGORIES = ['Utilities', 'Rent', 'Maintenance', 'Stationery', 'Salaries', 'Other'];

function monthBounds(m) {
  const [y, mo] = m.split('-').map(Number);
  const last = new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
  return { from: `${m}-01`, to: last };
}

export default function Expenses() {
  const { can } = useAuth();
  const [month, setMonth] = useState(thisMonth());
  const [category, setCategory] = useState('');
  const { from, to } = monthBounds(month);
  const { data, error, reload } = useFetch(`/accounts/expenses?from=${from}&to=${to}${category ? `&category=${category}` : ''}`);
  const [open, setOpen] = useState(false);
  const total = (data || []).reduce((a, e) => a + e.amount, 0);
  const byCat = {};
  (data || []).forEach((e) => { byCat[e.category] = (byCat[e.category] || 0) + e.amount; });
  const top = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];

  const remove = async (e) => {
    if (!confirm(`Delete this ${rs(e.amount)} expense? Its ledger entry is removed too.`)) return;
    await del(`/accounts/expenses/${e._id}`);
    reload();
  };

  return (
    <div>
      <PageHead title="Expenses" sub="Each expense posts a journal entry to the ledger.">
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month" />
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
        {can('expenses.create') && <button className="primary" onClick={() => setOpen(true)}>+ Add expense</button>}
      </PageHead>
      <div className="grid g3" style={{ marginBottom: 14 }}>
        <Stat label="Total this month" value={rs(total)} sub={`${data?.length || 0} entries`} />
        <Stat label="Largest category" value={top ? top[0] : '-'} sub={top ? rs(top[1]) : ''} />
        <Stat label="Paid from bank" value={rs((data || []).filter((e) => e.paidFrom === 'bank').reduce((a, e) => a + e.amount, 0))} />
      </div>
      <ErrorBox error={error} />
      <DataTable rows={data} empty="No expenses this month" columns={[
        { key: 'date', label: 'Date', render: (r) => fmtDate(r.date) },
        { key: 'category', label: 'Category', render: (r) => <Badge tone="brand">{r.category}</Badge> },
        { key: 'description', label: 'Description' },
        { key: 'vendor', label: 'Vendor' },
        { key: 'paidFrom', label: 'Paid from' },
        { key: 'billUrl', label: 'Bill', render: (r) => (r.billUrl ? <a href={r.billUrl} target="_blank" rel="noreferrer">View</a> : '') },
        { key: 'amount', label: 'Amount', num: true, render: (r) => rs(r.amount) },
        { key: '_a', label: '', render: (r) => (can('expenses.delete') ? <button className="sm danger" onClick={() => remove(r)}>Delete</button> : null) },
      ]} />
      {open && (
        <FormModal title="Add expense" onClose={() => setOpen(false)} initial={{ date: todayISO(), paidFrom: 'cash' }}
          onSubmit={async (v) => { await post('/accounts/expenses', { ...v, amount: Number(v.amount) }); reload(); }}
          fields={[
            { name: 'date', label: 'Date', type: 'date', required: true },
            { name: 'category', label: 'Category', type: 'select', required: true, options: CATEGORIES.map((c) => [c, c]) },
            { name: 'description', label: 'Description', full: true },
            { name: 'vendor', label: 'Vendor' },
            { name: 'amount', label: 'Amount (Rs)', type: 'number', required: true },
            { name: 'paidFrom', label: 'Paid from', type: 'select', required: true, options: [['cash', 'Cash in hand'], ['bank', 'Bank account']] },
            { name: 'billUrl', label: 'Bill / receipt link', placeholder: 'https://…' },
          ]} />
      )}
    </div>
  );
}
