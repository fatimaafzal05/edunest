import { useState } from 'react';
import { get } from '../api.js';
import { useFetch, PageHead, DataTable, ErrorBox, Badge } from '../components/ui.jsx';

const MODULES = ['auth', 'students', 'families', 'fees', 'exams', 'attendance', 'payroll', 'accounts', 'expenses', 'users', 'roles', 'settings', 'announcements', 'helpdesk'];
const TONE = { delete: 'bad', void: 'bad', discount_change: 'warn', mark_edit: 'warn', attendance_edit: 'warn', fee_collect: 'good', login: 'brand', logout_all: 'brand' };

function short(details) {
  if (!details) return '';
  const s = JSON.stringify(details);
  return s.length > 140 ? `${s.slice(0, 140)}…` : s;
}

export default function Audit() {
  const [module, setModule] = useState('');
  const { data, error } = useFetch(`/audit${module ? `?module=${module}` : ''}`);
  const [verify, setVerify] = useState(null);
  const [vErr, setVErr] = useState('');
  const check = async () => {
    setVErr(''); setVerify(null);
    try { setVerify(await get('/audit/verify')); } catch (e) { setVErr(e.message); }
  };
  return (
    <div>
      <PageHead title="Audit log" sub="Every fee collection, discount change, mark edit and login, stamped with who did it. Entries are hash-chained, so edits are detectable.">
        <select value={module} onChange={(e) => setModule(e.target.value)} aria-label="Module">
          <option value="">All modules</option>
          {MODULES.map((m) => <option key={m}>{m}</option>)}
        </select>
        <button onClick={check}>Verify integrity</button>
      </PageHead>
      <ErrorBox error={error || vErr} />
      {verify && (
        <div className={`alert ${verify.intact ? 'ok' : ''}`} style={{ marginBottom: 12 }}>
          {verify.intact ? `Chain intact: all ${verify.entries} entries verified.` : `Chain broken at entry ${verify.brokenAt}. The log may have been altered.`}
        </div>
      )}
      <DataTable rows={data} columns={[
        { key: 'createdAt', label: 'Time', render: (r) => <span className="nowrap">{new Date(r.createdAt).toLocaleString('en-GB')}</span> },
        { key: 'userName', label: 'User' },
        { key: 'action', label: 'Action', render: (r) => <Badge tone={TONE[r.action] ?? ''}>{r.action}</Badge> },
        { key: 'module', label: 'Module' },
        { key: 'details', label: 'Details', render: (r) => <code className="small" style={{ wordBreak: 'break-all' }}>{short(r.details)}</code> },
        { key: 'ip', label: 'IP', render: (r) => <span className="small muted">{r.ip}</span> },
      ]} />
    </div>
  );
}
