import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { rs, todayISO } from '../api.js';
import { useFetch, PageHead, Stat, ErrorBox, Loading, DataTable, Badge } from '../components/ui.jsx';
import TrendChart from '../components/TrendChart.jsx';

function TeacherHome() {
  const { user, can } = useAuth();
  const { data: diary } = useFetch(can('diary.view') ? `/diary?date=${todayISO()}` : null);
  const { data: tasks } = useFetch(can('tasks.view') ? '/tasks?status=open' : null);
  return (
    <div>
      <PageHead title={`Assalam o Alaikum, ${user.name.split(' ')[0]}`} sub="Your day at a glance" />
      <div className="grid g3" style={{ marginBottom: 16 }}>
        {can('attendance.mark') && <Link className="card" to="/app/attendance"><h3>Mark attendance</h3><p className="muted">Tap P / A / L for your sections. Parents of absent students get a WhatsApp alert.</p></Link>}
        {can('exams.marks') && <Link className="card" to="/app/exams"><h3>Enter marks</h3><p className="muted">Subject-wise marks entry from your phone.</p></Link>}
        {can('diary.create') && <Link className="card" to="/app/diary"><h3>Post homework</h3><p className="muted">Diary goes to the parent app, with seen receipts.</p></Link>}
      </div>
      <div className="grid g2">
        <div className="card"><h3>Today's diary</h3>{diary ? (diary.length ? diary.map((d) => <p key={d._id}><b>{d.classId?.name} {d.section}</b> {d.subject}: {d.text}</p>) : <p className="muted">Nothing posted yet.</p>) : <Loading />}</div>
        <div className="card"><h3>Open tasks</h3>{tasks ? (tasks.length ? tasks.map((t) => <p key={t._id}>{t.title} <Badge>{t.priority}</Badge></p>) : <p className="muted">No open tasks.</p>) : <Loading />}</div>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { can } = useAuth();
  const { data: d, error } = useFetch(can('reports.view') ? '/dashboard' : null);
  if (!can('reports.view')) return <TeacherHome />;
  if (error) return <ErrorBox error={error} />;
  if (!d) return <Loading />;
  const collectedPct = d.billed_this_month ? Math.round((d.collected_this_month / d.billed_this_month) * 100) : 0;
  return (
    <div>
      <PageHead title="Owner dashboard" sub={`${d.active_students} active students · ${d.families} families · ${d.staff} staff`}>
        {can('ai.owner') && <Link className="btn primary" to="/app/assistant">Ask the AI assistant</Link>}
      </PageHead>
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Stat label="Collected this month" value={rs(d.collected_this_month)} sub={`${collectedPct}% of ${rs(d.billed_this_month)} billed`} />
        <Stat label="Total outstanding" value={rs(d.total_outstanding)} sub={`${d.defaulter_families} families overdue`} />
        <Stat label="Attendance today" value={String(d.today_attendance).split(' ')[0]} sub={d.today_attendance} />
        <Stat label="Salaries + expenses (month)" value={rs(d.salaries_this_month + d.expenses_this_month)} sub={`Salaries ${rs(d.salaries_this_month)} · Expenses ${rs(d.expenses_this_month)}`} />
      </div>
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,2fr) minmax(0,1fr)', marginBottom: 14 }}>
        <div className="card"><h3>Fees collected vs expenses, last 12 months</h3><TrendChart data={d.trend} /></div>
        <div className="card stack">
          <h3>Needs attention</h3>
          <Link to="/app/fees">{d.pending_proofs} payment screenshot(s) to approve</Link>
          <Link to="/app/admissions">{d.new_inquiries} new admission inquiries</Link>
          <Link to="/app/fees">{d.defaulter_families} overdue families</Link>
        </div>
      </div>
      <div className="card">
        <div className="row between"><h3>Top defaulters</h3><Link to="/app/fees">Open fees</Link></div>
        <DataTable rows={d.top_defaulters} columns={[
          { key: 'guardian', label: 'Guardian' },
          { key: 'months', label: 'Months unpaid', num: true },
          { key: 'due', label: 'Due', num: true, render: (r) => rs(r.due) },
          { key: 'risk', label: 'Risk', num: true, render: (r) => <Badge tone={r.risk >= 60 ? 'bad' : r.risk >= 35 ? 'warn' : ''}>{r.risk}</Badge> },
        ]} empty="No overdue families" />
      </div>
    </div>
  );
}
