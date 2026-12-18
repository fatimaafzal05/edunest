import { useEffect, useState } from 'react';
import { get, post, rs, fmtDate, monthLabel, thisMonth, todayISO, downloadCSV } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useFetch, useClasses, PageHead, Tabs, DataTable, Modal, ErrorBox, Badge, Stat, ResourcePage, printNow, Loading } from '../components/ui.jsx';

const METHODS = [['cash', 'Cash'], ['easypaisa', 'Easypaisa'], ['jazzcash', 'JazzCash'], ['bank', 'Bank transfer'], ['1bill', '1Bill / bank app'], ['card', 'Card']];

function Receipt({ id, onClose }) {
  const { data: p } = useFetch(`/fees/payments/${id}/receipt`);
  const [thermal, setThermal] = useState(true);
  if (!p) return null;
  return (
    <Modal title={`Receipt ${p.receiptNo}`} onClose={onClose} footer={<><label className="check"><input type="checkbox" checked={thermal} onChange={(e) => setThermal(e.target.checked)} /> 80mm thermal</label><button className="primary" onClick={printNow}>Print</button></>}>
      <div className={`doc printable ${thermal ? 'thermal' : ''}`}>
        <h2>{p.school.name}</h2>
        <div className="sub">{p.school.address} {p.school.phone}</div>
        <div className="sub"><b>FEE RECEIPT {p.receiptNo}</b></div>
        <p>Date: {fmtDate(p.date)}<br />Family: {p.familyId?.guardianName} ({p.familyId?.familyNo})<br />Method: {p.method}{p.reference ? ` · Ref ${p.reference}` : ''}</p>
        <h2>{rs(p.amount)}</h2>
        <p>Remaining balance: <b>{rs(p.familyId?.balance)}</b><br />Received by: {p.receivedBy?.name || 'Online'}</p>
        <p className="sub">Thank you · شکریہ</p>
      </div>
    </Modal>
  );
}

function Counter() {
  const [q, setQ] = useState('');
  const [fams, setFams] = useState([]);
  const [fam, setFam] = useState(null);
  const [pay, setPay] = useState({ amount: '', method: 'cash', reference: '' });
  const [err, setErr] = useState('');
  const [receipt, setReceipt] = useState(null);
  useEffect(() => {
    const t = setTimeout(() => { if (q.length > 1) get(`/families?q=${encodeURIComponent(q)}`).then(setFams); else setFams([]); }, 250);
    return () => clearTimeout(t);
  }, [q]);
  const open = async (f) => { const d = await get(`/families/${f._id}`); setFam(d); setPay({ amount: d.outstanding || '', method: 'cash', reference: '' }); setFams([]); setQ(''); };
  const collect = async () => {
    setErr('');
    try {
      const r = await post('/fees/collect', { familyId: fam._id, ...pay, amount: Number(pay.amount) });
      setReceipt(r.payment._id); open(fam);
    } catch (e) { setErr(e.message); }
  };
  const open_ = fam?.challans.filter((c) => ['unpaid', 'partial'].includes(c.status)) || [];
  return (
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.4fr)' }}>
      <div className="card stack">
        <h3>Find family</h3>
        <input autoFocus placeholder="Guardian name, CNIC, phone or family no" value={q} onChange={(e) => setQ(e.target.value)} />
        {fams.map((f) => (
          <button key={f._id} style={{ justifyContent: 'space-between', width: '100%', gap: 10, textAlign: 'left' }} onClick={() => open(f)}>
            <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.guardianName} <span className="muted small">{f.children.map((c) => c.name).join(', ')}</span></span><b style={{ flexShrink: 0 }}>{rs(f.balance)}</b>
          </button>
        ))}
      </div>
      <div className="card stack">
        {!fam ? <p className="muted">Pick a family. All siblings are on one ledger; payments clear the oldest month first.</p> : (
          <>
            <div className="row between"><h3>{fam.guardianName}</h3><span className="muted">{fam.children.filter((c) => c.status === 'active').map((c) => `${c.name} (${c.classId?.name})`).join(', ')}</span></div>
            <DataTable rows={open_} empty="No dues. All clear." columns={[
              { key: 'month', label: 'Month', render: (r) => monthLabel(r.month) }, { key: 'challanNo', label: 'Challan' },
              { key: 'total', label: 'Total', num: true, render: (r) => rs(r.total) }, { key: 'paid', label: 'Paid', num: true, render: (r) => rs(r.paid) },
              { key: 'bal', label: 'Due', num: true, render: (r) => <b>{rs(r.total - r.paid)}</b> },
            ]} />
            <div className="row"><b>Total due: {rs(fam.outstanding)}</b></div>
            <ErrorBox error={err} />
            <div className="row">
              <input type="number" min="1" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} aria-label="Amount" style={{ width: 140 }} />
              <select value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>{METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              {pay.method !== 'cash' && <input placeholder="Transaction ref" value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} />}
              <button className="primary" disabled={!pay.amount} onClick={collect}>Collect {pay.amount ? rs(pay.amount) : ''}</button>
            </div>
            <p className="small muted">A WhatsApp receipt goes to the guardian automatically.</p>
          </>
        )}
      </div>
      {receipt && <Receipt id={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}

function ChallanCopies({ c, school }) {
  const copy = (label) => (
    <div className="copy">
      <h4>{school.name}</h4>
      <div style={{ textAlign: 'center' }}><b>{label}</b> · {monthLabel(c.month)}</div>
      <div>Challan {c.challanNo}<br />Bill consumer no: <b>{c.consumerNo}</b><br />Family: {c.familyId?.guardianName} ({c.familyId?.familyNo})<br />Due: {fmtDate(c.dueDate)}</div>
      <table style={{ marginTop: 6 }}><tbody>
        {c.lines.map((l, i) => <tr key={i}><td>{l.studentName}: {l.head}</td><td className="num">{l.amount}</td></tr>)}
        {c.discount > 0 && <tr><td>Discount</td><td className="num">-{c.discount}</td></tr>}
        {c.lateFee > 0 && <tr><td>Late fee</td><td className="num">{c.lateFee}</td></tr>}
        <tr><th>This month</th><th className="num">{c.total}</th></tr>
        {c.arrears > 0 && <tr><td>Previous dues</td><td className="num">{c.arrears}</td></tr>}
        <tr><th>Payable</th><th className="num">{c.total + (c.arrears || 0) - c.paid}</th></tr>
      </tbody></table>
      <div className="small" style={{ marginTop: 4 }}>Pay at counter, any bank app or Easypaisa/JazzCash using the consumer number.</div>
    </div>
  );
  return <div className="challan-set page-break" style={{ marginBottom: 12 }}>{copy('Bank copy')}{copy('School copy')}{copy('Parent copy')}</div>;
}

function Challans() {
  const { can } = useAuth();
  const classes = useClasses();
  const [month, setMonth] = useState(thisMonth());
  const [status, setStatus] = useState('');
  const { data, error, reload } = useFetch(`/fees/challans?month=${month}${status ? `&status=${status}` : ''}`, [month, status]);
  const { data: funds } = useFetch('/fees/funds');
  const { data: school } = useFetch('/school/settings');
  const [gen, setGen] = useState(null);
  const [msg, setMsg] = useState('');
  const [printing, setPrinting] = useState(false);
  const generate = async () => {
    try { const r = await post('/fees/challans/generate', { month: gen.month, dueDate: gen.dueDate || undefined, fundIds: gen.fundIds, classId: gen.classId || undefined }); setMsg(`${r.created} challans created, ${r.skipped} already existed.`); setGen(null); setMonth(gen.month); reload(); } catch (e) { setMsg(e.message); }
  };
  const voidIt = async (c) => { const reason = prompt('Reason for voiding?'); if (reason == null) return; try { await post(`/fees/challans/${c._id}/void`, { reason }); reload(); } catch (e) { alert(e.message); } };
  const totals = (data || []).reduce((a, c) => ({ t: a.t + c.total, p: a.p + c.paid }), { t: 0, p: 0 });
  return (
    <div className="stack">
      <div className="row no-print">
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        <select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option><option value="unpaid">Unpaid</option><option value="partial">Partial</option><option value="paid">Paid</option></select>
        <span className="muted">Billed {rs(totals.t)} · Collected {rs(totals.p)}</span>
        <span className="grow" />
        <button onClick={() => { setPrinting(true); printNow(); }}>Print all challans</button>
        {can('fees.generate') && <button className="primary" onClick={() => setGen({ month, fundIds: [] })}>Generate challans</button>}
      </div>
      {msg && <div className="alert info no-print">{msg}</div>}
      <ErrorBox error={error} />
      <div className="no-print">
        <DataTable rows={data} columns={[
          { key: 'challanNo', label: 'Challan' }, { key: 'consumerNo', label: 'Consumer no' },
          { key: 'fam', label: 'Family', render: (r) => r.familyId?.guardianName },
          { key: 'lines', label: 'Students', render: (r) => [...new Set(r.lines.map((l) => l.studentName))].join(', ') },
          { key: 'total', label: 'Total', num: true, render: (r) => rs(r.total) }, { key: 'paid', label: 'Paid', num: true, render: (r) => rs(r.paid) },
          { key: 'status', label: 'Status', render: (r) => <Badge>{r.status}</Badge> },
          { key: 'a', label: '', render: (r) => can('fees.void') && r.paid === 0 && r.status !== 'void' && <button className="sm danger" onClick={() => voidIt(r)}>Void</button> },
        ]} />
      </div>
      {printing && school && <div className="printable print-only" style={{ display: 'block' }}>{(data || []).map((c) => <ChallanCopies key={c._id} c={c} school={school} />)}</div>}
      {gen && (
        <Modal title="Generate monthly challans" onClose={() => setGen(null)} footer={<button className="primary" onClick={generate}>Generate</button>}>
          <div className="stack">
            <p className="muted">One challan per family: tuition for every active child minus their discount, plus selected funds. Families that already have a challan for the month are skipped.</p>
            <div className="form-grid">
              <label className="field">Month<input type="month" value={gen.month} onChange={(e) => setGen({ ...gen, month: e.target.value })} /></label>
              <label className="field">Due date<input type="date" value={gen.dueDate || ''} onChange={(e) => setGen({ ...gen, dueDate: e.target.value })} /></label>
              <label className="field">Only class (optional)<select value={gen.classId || ''} onChange={(e) => setGen({ ...gen, classId: e.target.value })}><option value="">All classes</option>{classes.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</select></label>
            </div>
            <b>Add funds</b>
            <div className="row">{(funds || []).filter((f) => f.active).map((f) => <label key={f._id} className="check"><input type="checkbox" checked={gen.fundIds.includes(f._id)} onChange={(e) => setGen({ ...gen, fundIds: e.target.checked ? [...gen.fundIds, f._id] : gen.fundIds.filter((x) => x !== f._id) })} />{f.name}</label>)}</div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Defaulters() {
  const { can } = useAuth();
  const classes = useClasses();
  const [classId, setClassId] = useState('');
  const { data, error } = useFetch(`/fees/defaulters${classId ? `?classId=${classId}` : ''}`, [classId]);
  const { data: ai } = useFetch('/ai/status');
  const [sel, setSel] = useState([]);
  const [opts, setOpts] = useState({ ai: true, lang: 'roman_urdu' });
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!confirm(`Send WhatsApp fee reminders to ${sel.length || data.length} families?`)) return;
    setBusy(true);
    try { const r = await post('/fees/reminders', { familyIds: sel, ai: opts.ai && ai?.enabled, lang: opts.lang }); setMsg(`${r.sent} reminders sent.`); } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  const toggle = (id) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  return (
    <div className="stack">
      <div className="row">
        <select value={classId} onChange={(e) => setClassId(e.target.value)}><option value="">All classes</option>{classes.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</select>
        {data && <span className="muted">{data.length} families · {rs(data.reduce((a, d) => a + d.due, 0))} overdue</span>}
        <span className="grow" />
        <button onClick={() => downloadCSV(`/fees/defaulters${classId ? `?classId=${classId}` : ''}`, 'defaulters.csv')}>Export</button>
        {can('fees.collect') && <>
          <label className="check"><input type="checkbox" checked={opts.ai} disabled={!ai?.enabled} onChange={(e) => setOpts({ ...opts, ai: e.target.checked })} /> ✨ AI-personalised</label>
          <select value={opts.lang} onChange={(e) => setOpts({ ...opts, lang: e.target.value })}><option value="roman_urdu">Roman Urdu</option><option value="urdu">اردو</option><option value="english">English</option></select>
          <button className="primary" disabled={busy || !data?.length} onClick={send}>{busy ? 'Sending…' : `Send reminders (${sel.length || 'all'})`}</button>
        </>}
      </div>
      {msg && <div className="alert info">{msg}</div>}
      <ErrorBox error={error} />
      <DataTable rows={data} empty="No overdue families" columns={[
        { key: 's', label: '', render: (r) => <input type="checkbox" checked={sel.includes(r.familyId)} onChange={() => toggle(r.familyId)} aria-label="Select" /> },
        { key: 'g', label: 'Guardian', render: (r) => <><b>{r.family?.guardianName}</b><div className="small muted">{r.family?.phone}</div></> },
        { key: 'c', label: 'Children', render: (r) => r.children.map((c) => `${c.name} (${c.class})`).join(', ') },
        { key: 'months', label: 'Months', render: (r) => r.months.map(monthLabel).join(', ') },
        { key: 'daysOverdue', label: 'Days late', num: true },
        { key: 'due', label: 'Due', num: true, render: (r) => <b>{rs(r.due)}</b> },
        { key: 'risk', label: 'Risk', num: true, render: (r) => <Badge tone={r.risk >= 60 ? 'bad' : r.risk >= 35 ? 'warn' : ''}>{r.risk}</Badge> },
      ]} />
      <p className="small muted">Risk (0-100) weighs months unpaid, days overdue and amount, so the office calls the right families first.</p>
    </div>
  );
}

function Proofs() {
  const { data, reload } = useFetch('/fees/payments?status=pending_review');
  const [view, setView] = useState(null);
  const review = async (p, approve) => {
    const reason = approve ? '' : prompt('Reason for rejecting?');
    if (!approve && reason == null) return;
    await post(`/fees/payments/${p._id}/review`, { approve, reason }); setView(null); reload();
  };
  return (
    <div className="stack">
      <p className="muted">Parents upload bank / Easypaisa / JazzCash screenshots from the parent app. Approving posts the payment and sends a receipt.</p>
      <DataTable rows={data} empty="No screenshots waiting" columns={[
        { key: 'createdAt', label: 'Uploaded', render: (r) => fmtDate(r.createdAt) }, { key: 'f', label: 'Family', render: (r) => r.familyId?.guardianName },
        { key: 'amount', label: 'Amount', num: true, render: (r) => rs(r.amount) }, { key: 'method', label: 'Method' }, { key: 'reference', label: 'Ref' },
        { key: 'a', label: '', render: (r) => <div className="row"><button className="sm" onClick={() => setView(r)}>View</button><button className="sm primary" onClick={() => review(r, true)}>Approve</button><button className="sm danger" onClick={() => review(r, false)}>Reject</button></div> },
      ]} />
      {view && <Modal title={`${view.familyId?.guardianName} · ${rs(view.amount)}`} onClose={() => setView(null)}>{view.proofUrl ? <img src={view.proofUrl} alt="Payment proof" style={{ maxWidth: '100%' }} /> : <p>No image attached.</p>}</Modal>}
    </div>
  );
}

function Daily() {
  const [date, setDate] = useState(todayISO());
  const { data } = useFetch(`/fees/daily?date=${date}`, [date]);
  const [receipt, setReceipt] = useState(null);
  if (!data) return <Loading />;
  return (
    <div className="stack">
      <div className="row"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /><button onClick={printNow}>Print cash book</button></div>
      <div className="printable stack">
        <div className="grid g3">
          <Stat label="Collected" value={rs(data.total)} sub={`${data.count} receipts`} />
          <Stat label="By method" value="" sub={Object.entries(data.byMethod).map(([k, v]) => `${k}: ${rs(v)}`).join(' · ') || '—'} />
          <Stat label="By counter user" value="" sub={Object.entries(data.byUser).map(([k, v]) => `${k}: ${rs(v)}`).join(' · ') || '—'} />
        </div>
        <DataTable rows={data.payments} onRow={(r) => setReceipt(r._id)} columns={[
          { key: 'receiptNo', label: 'Receipt' }, { key: 'f', label: 'Family', render: (r) => r.familyId?.guardianName }, { key: 'method', label: 'Method' },
          { key: 'by', label: 'By', render: (r) => r.receivedBy?.name || 'Online' }, { key: 'amount', label: 'Amount', num: true, render: (r) => rs(r.amount) },
        ]} />
      </div>
      {receipt && <Receipt id={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}

function Funds() {
  return (
    <ResourcePage title="School funds" sub="Exam, lab, sports, annual or generator funds. Add them to a month's challans when generating." endpoint="/fees/funds"
      columns={[{ key: 'name', label: 'Fund' }, { key: 'defaultAmount', label: 'Default amount', num: true, render: (r) => rs(r.defaultAmount) }, { key: 'active', label: 'Active', render: (r) => (r.active ? 'Yes' : 'No') }]}
      fields={[{ name: 'name', label: 'Fund name', required: true }, { name: 'defaultAmount', label: 'Amount per student', type: 'number' }, { name: 'active', label: 'Active', type: 'checkbox' }]} />
  );
}

export default function Fees() {
  const { can } = useAuth();
  const [tab, setTab] = useState(can('fees.collect') ? 'counter' : 'challans');
  const tabs = [
    ...(can('fees.collect') ? [['counter', 'Cash counter']] : []),
    ['challans', 'Challans'], ['defaulters', 'Defaulters'],
    ...(can('fees.collect') ? [['proofs', 'Payment screenshots']] : []),
    ['daily', 'Daily collection'], ['funds', 'Funds'],
  ];
  return (
    <div>
      <PageHead title="Fees & challans" sub="Family challans, two-click counter cash, bank / wallet consumer numbers, defaulters and reminders." />
      <Tabs value={tab} onChange={setTab} tabs={tabs} />
      {tab === 'counter' && <Counter />}
      {tab === 'challans' && <Challans />}
      {tab === 'defaulters' && <Defaulters />}
      {tab === 'proofs' && <Proofs />}
      {tab === 'daily' && <Daily />}
      {tab === 'funds' && <Funds />}
    </div>
  );
}
