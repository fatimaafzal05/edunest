import { useEffect, useState } from 'react';
import { post, todayISO } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useFetch, PageHead, ErrorBox, Loading, Stat } from '../components/ui.jsx';

const STATUSES = [['P', 'Present'], ['A', 'Absent'], ['L', 'Late'], ['LV', 'Leave']];

export default function StaffAttendance() {
  const { can } = useAuth();
  const [date, setDate] = useState(todayISO());
  const { data, error, reload } = useFetch(`/staff-attendance?date=${date}`);
  const [rows, setRows] = useState([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (data) setRows(data.staff.map((s) => ({ ...s }))); setMsg(''); }, [data]);

  const set = (i, k, v) => setRows((p) => p.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const allPresent = () => setRows((p) => p.map((r) => ({ ...r, status: r.status || 'P', inTime: r.inTime || '07:45' })));
  const save = async () => {
    setBusy(true); setMsg('');
    try {
      await post('/staff-attendance', { date, records: rows.filter((r) => r.status).map((r) => ({ staffId: r.staffId, status: r.status, inTime: r.inTime, outTime: r.outTime })) });
      setMsg('Saved'); reload();
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  const count = (s) => rows.filter((r) => r.status === s).length;
  const editable = can('staffAttendance.mark');

  return (
    <div>
      <PageHead title="Staff attendance" sub="Absences flow into the monthly payroll deduction.">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" />
        {editable && <button onClick={allPresent}>Mark rest present</button>}
        {editable && <button className="primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>}
      </PageHead>
      <ErrorBox error={error} />
      {msg && <div className={`alert ${msg === 'Saved' ? 'ok' : ''}`} style={{ marginBottom: 12 }}>{msg}</div>}
      <div className="grid g4" style={{ marginBottom: 14 }}>
        {STATUSES.map(([k, l]) => <Stat key={k} label={l} value={count(k)} />)}
      </div>
      {!data ? <Loading /> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Designation</th><th>Status</th><th>In</th><th>Out</th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.staffId}>
                  <td><b>{r.name}</b></td>
                  <td className="muted">{r.designation}</td>
                  <td>
                    <div className="att-btns">
                      {STATUSES.map(([k, l]) => (
                        <button key={k} title={l} aria-label={`${r.name} ${l}`} aria-pressed={r.status === k} className={`${r.status === k ? 'on' : ''} ${k}`} disabled={!editable} onClick={() => set(i, 'status', k)}>{k}</button>
                      ))}
                    </div>
                  </td>
                  <td><input type="time" value={r.inTime || ''} disabled={!editable} onChange={(e) => set(i, 'inTime', e.target.value)} aria-label="In time" /></td>
                  <td><input type="time" value={r.outTime || ''} disabled={!editable} onChange={(e) => set(i, 'outTime', e.target.value)} aria-label="Out time" /></td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={5} className="empty">No active staff</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
