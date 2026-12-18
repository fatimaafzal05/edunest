import { useState } from 'react';
import { post, put, rs, fmtDate, thisMonth, monthLabel } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useFetch, PageHead, DataTable, Modal, Tabs, ErrorBox, Badge, Stat, FormModal, printNow } from '../components/ui.jsx';

function SlipModal({ id, onClose }) {
  const { data } = useFetch(`/hr/payroll/${id}/slip`);
  return (
    <Modal title="Salary slip" onClose={onClose} footer={<><button onClick={onClose}>Close</button><button className="primary" onClick={printNow}>Print</button></>}>
      {!data ? <div className="empty">Loading…</div> : (
        <div className="printable doc">
          <h2>{data.school?.name}</h2>
          <div className="sub">{data.school?.address}<br />Salary slip for {monthLabel(data.month)}</div>
          <table><tbody>
            <tr><th>Employee</th><td>{data.staffId?.name} ({data.staffId?.employeeNo})</td></tr>
            <tr><th>Designation</th><td>{data.staffId?.designation}</td></tr>
            <tr><th>CNIC</th><td>{data.staffId?.cnic}</td></tr>
            <tr><th>Bank account</th><td>{data.staffId?.bankAccount}</td></tr>
          </tbody></table>
          <table style={{ marginTop: 10 }}>
            <thead><tr><th>Earnings</th><th className="num">Amount</th><th>Deductions</th><th className="num">Amount</th></tr></thead>
            <tbody>
              <tr><td>Basic salary</td><td className="num">{rs(data.basic)}</td><td>Absent days ({data.absentDays || 0})</td><td className="num">{rs(data.absentDeduction)}</td></tr>
              <tr><td>Allowances</td><td className="num">{rs(data.allowances)}</td><td>Loan instalment</td><td className="num">{rs(data.loanDeduction)}</td></tr>
              <tr><td>Bonus</td><td className="num">{rs(data.bonus)}</td><td>Other</td><td className="num">{rs(data.otherDeduction)}</td></tr>
              <tr><th>Gross</th><th className="num">{rs(data.basic + data.allowances + (data.bonus || 0))}</th><th>Total deductions</th><th className="num">{rs(data.absentDeduction + data.loanDeduction + data.otherDeduction)}</th></tr>
            </tbody>
          </table>
          <h3 style={{ marginTop: 12 }}>Net pay: {rs(data.net)}</h3>
          <p>Status: {data.status}{data.paidOn ? ` on ${fmtDate(data.paidOn)} by ${data.method}` : ''}</p>
          <p style={{ marginTop: 40 }}>__________________ Employee signature &nbsp;&nbsp;&nbsp; __________________ Authorised by</p>
        </div>
      )}
    </Modal>
  );
}

function PayrollTab({ can }) {
  const [month, setMonth] = useState(thisMonth());
  const { data, error, reload } = useFetch(`/hr/payroll?month=${month}`);
  const [msg, setMsg] = useState('');
  const [edit, setEdit] = useState(null);
  const [slip, setSlip] = useState(null);

  const generate = async () => {
    setMsg('');
    try { const r = await post('/hr/payroll/generate', { month }); setMsg(`Generated ${r.created} payslips`); reload(); } catch (e) { setMsg(e.message); }
  };
  const pay = async (p) => {
    const method = prompt(`Pay ${p.staffId?.name} ${rs(p.net)}. Method (cash or bank):`, 'bank');
    if (!method) return;
    try { await post(`/hr/payroll/${p._id}/pay`, { method: method === 'cash' ? 'cash' : 'bank' }); reload(); } catch (e) { alert(e.message); }
  };
  const ded = (p) => (p.absentDeduction || 0) + (p.loanDeduction || 0) + (p.otherDeduction || 0);
  const totals = (data || []).reduce((a, p) => ({ net: a.net + p.net, paid: a.paid + (p.status === 'paid' ? p.net : 0) }), { net: 0, paid: 0 });

  return (
    <div className="stack">
      <div className="row between">
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month" />
        {can('payroll.generate') && <button className="primary" onClick={generate}>Generate payslips for {monthLabel(month)}</button>}
      </div>
      {msg && <div className="alert info">{msg}</div>}
      <ErrorBox error={error} />
      <div className="grid g3">
        <Stat label="Net payroll" value={rs(totals.net)} sub={`${data?.length || 0} staff`} />
        <Stat label="Paid" value={rs(totals.paid)} />
        <Stat label="Outstanding" value={rs(totals.net - totals.paid)} />
      </div>
      <DataTable rows={data} empty="No payslips yet for this month. Generate them above." columns={[
        { key: 'staff', label: 'Staff', render: (r) => <><b>{r.staffId?.name}</b><div className="small muted">{r.staffId?.designation}</div></> },
        { key: 'basic', label: 'Basic', num: true, render: (r) => rs(r.basic) },
        { key: 'allowances', label: 'Allowances', num: true, render: (r) => rs(r.allowances) },
        { key: 'bonus', label: 'Bonus', num: true, render: (r) => rs(r.bonus) },
        { key: 'ded', label: 'Deductions', num: true, render: (r) => <span title={`Absent ${r.absentDays || 0} days`}>{rs(ded(r))}</span> },
        { key: 'net', label: 'Net', num: true, render: (r) => <b>{rs(r.net)}</b> },
        { key: 'status', label: 'Status', render: (r) => <Badge>{r.status}</Badge> },
        { key: '_a', label: '', render: (r) => (
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="sm" onClick={() => setSlip(r._id)}>Slip</button>
            {r.status !== 'paid' && can('payroll.generate') && <button className="sm" onClick={() => setEdit(r)}>Adjust</button>}
            {r.status !== 'paid' && can('payroll.pay') && <button className="sm primary" onClick={() => pay(r)}>Pay</button>}
          </div>
        ) },
      ]} />
      {edit && (
        <FormModal title={`Adjust ${edit.staffId?.name}`} onClose={() => setEdit(null)} initial={{ bonus: edit.bonus || 0, otherDeduction: edit.otherDeduction || 0, absentDeduction: edit.absentDeduction || 0, loanDeduction: edit.loanDeduction || 0 }}
          onSubmit={async (v) => { await put(`/hr/payroll/${edit._id}`, v); reload(); }}
          fields={[
            { name: 'bonus', label: 'Bonus', type: 'number' },
            { name: 'otherDeduction', label: 'Other deduction', type: 'number' },
            { name: 'absentDeduction', label: 'Absent deduction', type: 'number' },
            { name: 'loanDeduction', label: 'Loan instalment', type: 'number' },
          ]} />
      )}
      {slip && <SlipModal id={slip} onClose={() => setSlip(null)} />}
    </div>
  );
}

function LoansTab({ can }) {
  const { data, error, reload } = useFetch('/hr/loans');
  const { data: staff } = useFetch('/hr/staff?status=active');
  const [open, setOpen] = useState(false);
  return (
    <div className="stack">
      {can('payroll.loans') && <div className="row" style={{ justifyContent: 'flex-end' }}><button className="primary" onClick={() => setOpen(true)}>+ Issue loan</button></div>}
      <ErrorBox error={error} />
      <DataTable rows={data} empty="No staff loans" columns={[
        { key: 'staff', label: 'Staff', render: (r) => r.staffId?.name },
        { key: 'issuedOn', label: 'Issued', render: (r) => fmtDate(r.issuedOn) },
        { key: 'reason', label: 'Reason' },
        { key: 'amount', label: 'Amount', num: true, render: (r) => rs(r.amount) },
        { key: 'monthlyDeduction', label: 'Monthly', num: true, render: (r) => rs(r.monthlyDeduction) },
        { key: 'remaining', label: 'Remaining', num: true, render: (r) => (r.remaining > 0 ? rs(r.remaining) : <Badge tone="good">cleared</Badge>) },
      ]} />
      {open && (
        <FormModal title="Issue staff loan" onClose={() => setOpen(false)} initial={{ paidFrom: 'cash' }}
          onSubmit={async (v) => { await post('/hr/loans', { ...v, amount: Number(v.amount), monthlyDeduction: Number(v.monthlyDeduction) }); reload(); }}
          fields={[
            { name: 'staffId', label: 'Staff member', type: 'select', required: true, options: (staff || []).map((s) => [s._id, s.name]) },
            { name: 'amount', label: 'Loan amount', type: 'number', required: true },
            { name: 'monthlyDeduction', label: 'Monthly instalment', type: 'number', required: true },
            { name: 'paidFrom', label: 'Paid from', type: 'select', options: [['cash', 'Cash'], ['bank', 'Bank']] },
            { name: 'reason', label: 'Reason', full: true },
          ]} />
      )}
    </div>
  );
}

export default function Payroll() {
  const { can } = useAuth();
  const [tab, setTab] = useState('payroll');
  return (
    <div>
      <PageHead title="Payroll" sub="Monthly payslips with absence and loan deductions. Payments post to the ledger." />
      <Tabs value={tab} onChange={setTab} tabs={[['payroll', 'Payslips'], ['loans', 'Loans & advances']]} />
      {tab === 'payroll' ? <PayrollTab can={can} /> : <LoansTab can={can} />}
    </div>
  );
}
