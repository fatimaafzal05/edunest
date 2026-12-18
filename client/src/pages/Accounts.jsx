import { useState } from 'react';
import { post, rs, fmtDate, todayISO } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useFetch, PageHead, DataTable, Modal, Tabs, ErrorBox, Badge, Stat, FormModal } from '../components/ui.jsx';

const firstOfMonth = () => `${todayISO().slice(0, 8)}01`;
const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v)).toString();

function DateRange({ from, to, setFrom, setTo }) {
  return (
    <>
      <label className="field">From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
      <label className="field">To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
    </>
  );
}

function TrialBalance() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState(todayISO());
  const { data, error } = useFetch(`/accounts/trial-balance?${qs({ from, to })}`);
  const rows = data?.rows?.filter((r) => r.debit || r.credit);
  return (
    <div className="stack">
      <div className="row"><DateRange from={from} to={to} setFrom={setFrom} setTo={setTo} /></div>
      <ErrorBox error={error} />
      <DataTable rows={rows} columns={[
        { key: 'code', label: 'Code' }, { key: 'name', label: 'Account' }, { key: 'type', label: 'Type', render: (r) => <Badge>{r.type}</Badge> },
        { key: 'debit', label: 'Debit', num: true, render: (r) => rs(r.debit) }, { key: 'credit', label: 'Credit', num: true, render: (r) => rs(r.credit) },
        { key: 'balance', label: 'Balance', num: true, render: (r) => rs(r.balance) },
      ]} />
      {data && (
        <div className="row">
          <b>Total debit {rs(data.totalDebit)} · Total credit {rs(data.totalCredit)}</b>
          {Math.abs(data.totalDebit - data.totalCredit) < 1 ? <Badge tone="good">Balanced</Badge> : <Badge tone="bad">Not balanced</Badge>}
        </div>
      )}
    </div>
  );
}

function PnL() {
  const [from, setFrom] = useState(firstOfMonth());
  const [to, setTo] = useState(todayISO());
  const { data, error } = useFetch(`/accounts/pnl?${qs({ from, to })}`);
  const list = (arr) => arr?.filter((a) => a.balance).map((a) => <tr key={a._id}><td>{a.name}</td><td className="num">{rs(a.balance)}</td></tr>);
  return (
    <div className="stack">
      <div className="row"><DateRange from={from} to={to} setFrom={setFrom} setTo={setTo} /></div>
      <ErrorBox error={error} />
      {data && (
        <>
          <div className="grid g3">
            <Stat label="Income" value={rs(data.totalIncome)} />
            <Stat label="Expenses" value={rs(data.totalExpense)} />
            <Stat label={data.net >= 0 ? 'Net profit' : 'Net loss'} value={rs(data.net)} />
          </div>
          <div className="grid g2">
            <div className="card flat"><h3>Income</h3><table><tbody>{list(data.income)}</tbody></table></div>
            <div className="card flat"><h3>Expenses</h3><table><tbody>{list(data.expense)}</tbody></table></div>
          </div>
        </>
      )}
    </div>
  );
}

function BalanceSheet() {
  const [to, setTo] = useState(todayISO());
  const { data, error } = useFetch(`/accounts/balance-sheet?${qs({ to })}`);
  const list = (arr) => arr?.filter((a) => a.balance).map((a) => <tr key={a._id}><td>{a.name}</td><td className="num">{rs(a.balance)}</td></tr>);
  return (
    <div className="stack">
      <div className="row"><label className="field">As of<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label></div>
      <ErrorBox error={error} />
      {data && (
        <div className="grid g2">
          <div className="card flat">
            <h3>Assets</h3>
            <table><tbody>{list(data.assets)}<tr><th>Total assets</th><th className="num">{rs(data.totalAssets)}</th></tr></tbody></table>
          </div>
          <div className="card flat">
            <h3>Liabilities & equity</h3>
            <table><tbody>
              {list(data.liabilities)}{list(data.equity)}
              <tr><td>Retained earnings</td><td className="num">{rs(data.retainedEarnings)}</td></tr>
              <tr><th>Total</th><th className="num">{rs(data.totalLiabilitiesEquity)}</th></tr>
            </tbody></table>
          </div>
        </div>
      )}
      {data && (Math.abs(data.totalAssets - data.totalLiabilitiesEquity) < 1 ? <Badge tone="good">Balanced</Badge> : <Badge tone="bad">Out of balance</Badge>)}
    </div>
  );
}

function Ledger() {
  const { data: chart } = useFetch('/accounts/chart');
  const [code, setCode] = useState('1000');
  const [from, setFrom] = useState(firstOfMonth());
  const [to, setTo] = useState(todayISO());
  const { data, error } = useFetch(code ? `/accounts/ledger/${code}?${qs({ from, to })}` : null);
  return (
    <div className="stack">
      <div className="row">
        <label className="field">Account
          <select value={code} onChange={(e) => setCode(e.target.value)}>
            {(chart || []).map((a) => <option key={a._id} value={a.code}>{a.code} · {a.name}</option>)}
          </select>
        </label>
        <DateRange from={from} to={to} setFrom={setFrom} setTo={setTo} />
      </div>
      <ErrorBox error={error} />
      {data && <div className="row"><span>Opening balance <b>{rs(data.opening)}</b></span><span>Closing balance <b>{rs(data.closing)}</b></span></div>}
      <DataTable rows={data?.rows} empty="No entries in this period" columns={[
        { key: 'date', label: 'Date', render: (r) => fmtDate(r.date) }, { key: 'memo', label: 'Memo' }, { key: 'ref', label: 'Ref' },
        { key: 'source', label: 'Source', render: (r) => <Badge>{r.source}</Badge> },
        { key: 'debit', label: 'Debit', num: true, render: (r) => (r.debit ? rs(r.debit) : '') },
        { key: 'credit', label: 'Credit', num: true, render: (r) => (r.credit ? rs(r.credit) : '') },
        { key: 'balance', label: 'Balance', num: true, render: (r) => rs(r.balance) },
      ]} />
    </div>
  );
}

function JournalModal({ chart, onClose, onSaved }) {
  const [memo, setMemo] = useState('');
  const [date, setDate] = useState(todayISO());
  const [lines, setLines] = useState([{ accountId: '', debit: '', credit: '' }, { accountId: '', debit: '', credit: '' }]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const d = lines.reduce((a, l) => a + (Number(l.debit) || 0), 0);
  const c = lines.reduce((a, l) => a + (Number(l.credit) || 0), 0);
  const balanced = d > 0 && Math.abs(d - c) < 0.001 && lines.every((l) => !(l.debit || l.credit) || l.accountId);
  const set = (i, k, v) => setLines((p) => p.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const save = async () => {
    setBusy(true); setErr('');
    try {
      await post('/accounts/journal', { memo, date, lines: lines.filter((l) => l.accountId && (l.debit || l.credit)).map((l) => ({ accountId: l.accountId, debit: Number(l.debit) || 0, credit: Number(l.credit) || 0 })) });
      onSaved(); onClose();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal title="New journal entry" onClose={onClose} wide footer={<><button onClick={onClose}>Cancel</button><button className="primary" disabled={!balanced || busy} onClick={save}>Post entry</button></>}>
      <div className="stack">
        <ErrorBox error={err} />
        <div className="form-grid">
          <label className="field">Date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="field">Memo<input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="e.g. Owner capital injected" /></label>
        </div>
        <table>
          <thead><tr><th>Account</th><th className="num">Debit</th><th className="num">Credit</th><th /></tr></thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i}>
                <td><select value={l.accountId} onChange={(e) => set(i, 'accountId', e.target.value)} style={{ width: '100%' }}>
                  <option value="">Account…</option>
                  {chart.map((a) => <option key={a._id} value={a._id}>{a.code} · {a.name}</option>)}
                </select></td>
                <td><input type="number" min="0" value={l.debit} onChange={(e) => set(i, 'debit', e.target.value)} style={{ width: 120 }} /></td>
                <td><input type="number" min="0" value={l.credit} onChange={(e) => set(i, 'credit', e.target.value)} style={{ width: 120 }} /></td>
                <td>{lines.length > 2 && <button className="sm ghost" onClick={() => setLines(lines.filter((_, j) => j !== i))}>✕</button>}</td>
              </tr>
            ))}
            <tr><th>Total</th><th className="num">{rs(d)}</th><th className="num">{rs(c)}</th><th /></tr>
          </tbody>
        </table>
        <div className="row between">
          <button className="sm" onClick={() => setLines([...lines, { accountId: '', debit: '', credit: '' }])}>+ Add line</button>
          {balanced ? <Badge tone="good">Balanced</Badge> : <Badge tone="warn">Debits must equal credits ({rs(Math.abs(d - c))} off)</Badge>}
        </div>
      </div>
    </Modal>
  );
}

function Journal({ can }) {
  const { data: chart } = useFetch('/accounts/chart');
  const [source, setSource] = useState('');
  const { data, error, reload } = useFetch(`/accounts/journal?${qs({ source })}`);
  const [open, setOpen] = useState(false);
  return (
    <div className="stack">
      <div className="row between">
        <select value={source} onChange={(e) => setSource(e.target.value)} aria-label="Source">
          <option value="">All sources</option>
          {['fee', 'fee_void', 'payroll', 'expense', 'manual'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        {can('accounts.journal') && <button className="primary" onClick={() => setOpen(true)}>+ New journal entry</button>}
      </div>
      <ErrorBox error={error} />
      <DataTable rows={data} columns={[
        { key: 'date', label: 'Date', render: (r) => fmtDate(r.date) },
        { key: 'memo', label: 'Memo' },
        { key: 'source', label: 'Source', render: (r) => <Badge>{r.source}</Badge> },
        { key: 'lines', label: 'Lines', render: (r) => (
          <div className="small">{r.lines.map((l, i) => <div key={i}>{l.accountId?.code} {l.accountId?.name}: {l.debit ? `Dr ${rs(l.debit)}` : `Cr ${rs(l.credit)}`}</div>)}</div>
        ) },
      ]} />
      {open && chart && <JournalModal chart={chart} onClose={() => setOpen(false)} onSaved={reload} />}
    </div>
  );
}

function Chart({ can }) {
  const { data, error, reload } = useFetch('/accounts/chart');
  const [open, setOpen] = useState(false);
  return (
    <div className="stack">
      {can('accounts.chart') && <div className="row" style={{ justifyContent: 'flex-end' }}><button className="primary" onClick={() => setOpen(true)}>+ Add account</button></div>}
      <ErrorBox error={error} />
      <DataTable rows={data} columns={[
        { key: 'code', label: 'Code' }, { key: 'name', label: 'Name' }, { key: 'type', label: 'Type', render: (r) => <Badge>{r.type}</Badge> },
        { key: 'system', label: '', render: (r) => (r.system ? <span className="muted small">system</span> : '') },
      ]} />
      {open && (
        <FormModal title="Add account" onClose={() => setOpen(false)} onSubmit={async (v) => { await post('/accounts/chart', v); reload(); }} fields={[
          { name: 'code', label: 'Code', required: true, placeholder: 'e.g. 5600' },
          { name: 'name', label: 'Name', required: true },
          { name: 'type', label: 'Type', type: 'select', required: true, options: ['asset', 'liability', 'equity', 'income', 'expense'].map((t) => [t, t]) },
        ]} />
      )}
    </div>
  );
}

export default function Accounts() {
  const { can } = useAuth();
  const [tab, setTab] = useState('tb');
  return (
    <div>
      <PageHead title="Accounts & ledger" sub="Double-entry books. Fees, payroll and expenses post here automatically." />
      <Tabs value={tab} onChange={setTab} tabs={[['tb', 'Trial balance'], ['pnl', 'Profit & loss'], ['bs', 'Balance sheet'], ['ledger', 'Cash book / ledger'], ['journal', 'Journal'], ['chart', 'Chart of accounts']]} />
      {tab === 'tb' && <TrialBalance />}
      {tab === 'pnl' && <PnL />}
      {tab === 'bs' && <BalanceSheet />}
      {tab === 'ledger' && <Ledger />}
      {tab === 'journal' && <Journal can={can} />}
      {tab === 'chart' && <Chart can={can} />}
    </div>
  );
}
