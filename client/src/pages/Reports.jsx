import { useState } from 'react';
import { downloadCSV, todayISO, thisMonth } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useFetch, PageHead, DataTable, ErrorBox } from '../components/ui.jsx';

const LABELS = {
  'daily-collection': 'Daily fee collection', defaulters: 'Fee defaulters', 'monthly-fee': 'Monthly fee status', 'class-strength': 'Class strength',
  admissions: 'New admissions', withdrawals: 'Withdrawals & alumni', inquiries: 'Admission inquiries', payroll: 'Payroll sheet', staff: 'Staff list',
  expenses: 'Expenses', 'exam-heatmap': 'Exam subject averages',
};
// Which inputs each report reads
const INPUTS = {
  'daily-collection': ['date'], 'monthly-fee': ['month'], payroll: ['month'], admissions: ['from', 'to'], expenses: ['from', 'to'],
};

const pretty = (k) => k.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

export default function Reports() {
  const { can } = useAuth();
  const { data: list } = useFetch('/reports');
  const [name, setName] = useState('defaulters');
  const [p, setP] = useState({ date: todayISO(), month: thisMonth(), from: `${thisMonth()}-01`, to: todayISO() });
  const params = new URLSearchParams(Object.fromEntries((INPUTS[name] || []).map((k) => [k, p[k]]))).toString();
  const path = `/reports/${name}${params ? `?${params}` : ''}`;
  const { data, error } = useFetch(path);
  const [err, setErr] = useState('');

  const rows = Array.isArray(data) ? data : null;
  const cols = rows?.length ? Object.keys(rows[0]).map((k) => ({
    key: k, label: pretty(k), num: typeof rows[0][k] === 'number',
    render: (r) => (typeof r[k] === 'number' ? r[k].toLocaleString('en-PK') : r[k] == null ? '' : String(r[k])),
  })) : [{ key: 'x', label: '' }];

  return (
    <div>
      <PageHead title="Reports" sub="Every report can be exported to Excel (CSV).">
        <select value={name} onChange={(e) => setName(e.target.value)} aria-label="Report">
          {(list || Object.keys(LABELS)).map((n) => <option key={n} value={n}>{LABELS[n] || n}</option>)}
        </select>
        {(INPUTS[name] || []).map((k) => (
          <label key={k} className="field">{pretty(k)}
            <input type={k === 'month' ? 'month' : 'date'} value={p[k]} onChange={(e) => setP({ ...p, [k]: e.target.value })} />
          </label>
        ))}
        {can('reports.export') && (
          <button onClick={() => downloadCSV(path, `${name}.csv`).catch((e) => setErr(e.message))}>Export CSV</button>
        )}
      </PageHead>
      <ErrorBox error={error || err} />
      {rows && <p className="muted small">{rows.length} rows</p>}
      <DataTable rows={rows} columns={cols} empty="No rows for this report" />
    </div>
  );
}
