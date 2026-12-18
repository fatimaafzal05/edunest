import { useState } from 'react';
import { useFetch, PageHead, DataTable, ErrorBox, Badge, Stat } from '../components/ui.jsx';

const KINDS = ['absence', 'fee_reminder', 'receipt', 'result', 'diary', 'circular', 'summary', 'admission'];

export default function Messages() {
  const [status, setStatus] = useState('');
  const [kind, setKind] = useState('');
  const qs = new URLSearchParams(Object.entries({ status, kind }).filter(([, v]) => v)).toString();
  const { data, error, reload } = useFetch(`/outbox${qs ? `?${qs}` : ''}`);
  const count = (s) => (data || []).filter((m) => m.status === s).length;
  return (
    <div>
      <PageHead title="WhatsApp & SMS log" sub="Every message the system sent or queued: absence alerts, fee reminders, receipts, results and circulars.">
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="">All statuses</option>
          {['queued', 'sent', 'failed', 'logged'].map((s) => <option key={s}>{s}</option>)}
        </select>
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Type">
          <option value="">All types</option>
          {KINDS.map((k) => <option key={k} value={k}>{k.replace('_', ' ')}</option>)}
        </select>
        <button onClick={reload}>Refresh</button>
      </PageHead>
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Stat label="Sent" value={count('sent')} />
        <Stat label="Queued" value={count('queued')} />
        <Stat label="Failed" value={count('failed')} sub="Retried every 15 minutes" />
        <Stat label="Logged only" value={count('logged')} sub="WhatsApp not connected yet" />
      </div>
      <ErrorBox error={error} />
      <DataTable rows={data} empty="No messages yet" columns={[
        { key: 'createdAt', label: 'Time', render: (r) => <span className="nowrap">{new Date(r.createdAt).toLocaleString('en-GB')}</span> },
        { key: 'channel', label: 'Channel' },
        { key: 'kind', label: 'Type', render: (r) => <Badge tone="brand">{r.kind}</Badge> },
        { key: 'to', label: 'To' },
        { key: 'body', label: 'Message', render: (r) => <div className="small" style={{ whiteSpace: 'pre-wrap', maxWidth: 480 }}>{r.body}</div> },
        { key: 'status', label: 'Status', render: (r) => <span title={r.error || ''}><Badge>{r.status}</Badge></span> },
      ]} />
    </div>
  );
}
