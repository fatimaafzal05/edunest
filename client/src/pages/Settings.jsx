import { useEffect, useState } from 'react';
import { get, post, put, fmtDate } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useFetch, PageHead, DataTable, Modal, Tabs, ErrorBox, Badge, FormModal, ResourcePage, Loading } from '../components/ui.jsx';

// ---------------- School profile ----------------
function Profile({ canEdit }) {
  const { data, error } = useFetch('/school/settings');
  const [v, setV] = useState(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { if (data) setV(structuredClone(data)); }, [data]);
  if (!v) return error ? <ErrorBox error={error} /> : <Loading />;
  const set = (k, val) => setV({ ...v, [k]: val });
  const setS = (k, val) => setV({ ...v, settings: { ...v.settings, [k]: val } });
  const setBand = (i, k, val) => setS('gradeBands', v.settings.gradeBands.map((b, j) => (j === i ? { ...b, [k]: k === 'grade' || k === 'remark' ? val : Number(val) } : b)));
  const save = async () => {
    setMsg('');
    try {
      await put('/school/settings', { name: v.name, phone: v.phone, email: v.email, address: v.address, city: v.city, logoUrl: v.logoUrl, ownerPhone: v.ownerPhone, settings: v.settings });
      setMsg('Saved');
    } catch (e) { setMsg(e.message); }
  };
  const link = `${location.origin}/apply/${v.slug}`;
  return (
    <div className="stack">
      {msg && <div className={`alert ${msg === 'Saved' ? 'ok' : ''}`}>{msg}</div>}
      <div className="card flat">
        <h3>School</h3>
        <div className="form-grid">
          {[['name', 'School name'], ['city', 'City'], ['phone', 'Office phone'], ['email', 'Email'], ['ownerPhone', 'Owner WhatsApp (AI + weekly summary)'], ['logoUrl', 'Logo URL']].map(([k, l]) => (
            <label key={k} className="field">{l}<input value={v[k] || ''} onChange={(e) => set(k, e.target.value)} disabled={!canEdit} /></label>
          ))}
          <label className="field full">Address<input value={v.address || ''} onChange={(e) => set('address', e.target.value)} disabled={!canEdit} /></label>
        </div>
      </div>
      <div className="card flat">
        <h3>Online admission form</h3>
        <p className="muted">Share this link on your website, Facebook page or WhatsApp status. Submissions appear under Admissions.</p>
        <div className="row"><code>{link}</code><button className="sm" onClick={() => navigator.clipboard?.writeText(link)}>Copy</button><a className="btn sm" href={link} target="_blank" rel="noreferrer">Open</a></div>
      </div>
      <div className="card flat">
        <h3>Fees, exams & alerts</h3>
        <div className="form-grid">
          <label className="field">Fee due day of month<input type="number" min="1" max="28" value={v.settings.feeDueDay} onChange={(e) => setS('feeDueDay', Number(e.target.value))} disabled={!canEdit} /></label>
          <label className="field">Late fee after due date (Rs)<input type="number" min="0" value={v.settings.lateFee} onChange={(e) => setS('lateFee', Number(e.target.value))} disabled={!canEdit} /></label>
          <label className="field">Passing percentage<input type="number" min="0" max="100" value={v.settings.passingPercent} onChange={(e) => setS('passingPercent', Number(e.target.value))} disabled={!canEdit} /></label>
          <div />
          <label className="check"><input type="checkbox" checked={!!v.settings.absenceAlerts} onChange={(e) => setS('absenceAlerts', e.target.checked)} disabled={!canEdit} /> Send WhatsApp absence alerts to parents</label>
          <label className="check"><input type="checkbox" checked={!!v.settings.parentAI} onChange={(e) => setS('parentAI', e.target.checked)} disabled={!canEdit} /> Let parents use the AI assistant</label>
        </div>
      </div>
      <div className="card flat">
        <h3>Grade bands</h3>
        <table>
          <thead><tr><th>Grade</th><th>Min %</th><th>Max %</th><th>Remark</th><th /></tr></thead>
          <tbody>
            {v.settings.gradeBands.map((b, i) => (
              <tr key={i}>
                <td><input value={b.grade} onChange={(e) => setBand(i, 'grade', e.target.value)} style={{ width: 70 }} disabled={!canEdit} /></td>
                <td><input type="number" value={b.min} onChange={(e) => setBand(i, 'min', e.target.value)} style={{ width: 90 }} disabled={!canEdit} /></td>
                <td><input type="number" value={b.max} onChange={(e) => setBand(i, 'max', e.target.value)} style={{ width: 90 }} disabled={!canEdit} /></td>
                <td><input value={b.remark || ''} onChange={(e) => setBand(i, 'remark', e.target.value)} disabled={!canEdit} /></td>
                <td>{canEdit && <button className="sm ghost" onClick={() => setS('gradeBands', v.settings.gradeBands.filter((_, j) => j !== i))}>✕</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {canEdit && <button className="sm" style={{ marginTop: 8 }} onClick={() => setS('gradeBands', [...v.settings.gradeBands, { grade: '', min: 0, max: 0, remark: '' }])}>+ Add band</button>}
      </div>
      {canEdit && <div className="row" style={{ justifyContent: 'flex-end' }}><button className="primary" onClick={save}>Save settings</button></div>}
    </div>
  );
}

// ---------------- Users ----------------
function Users() {
  const { data, error, reload } = useFetch('/school/users');
  const { data: roles } = useFetch('/school/roles');
  const { data: staff } = useFetch('/hr/staff');
  const [edit, setEdit] = useState(null);
  const [msg, setMsg] = useState('');
  const roleOpts = (roles || []).filter((r) => r.name !== 'parent').map((r) => [r._id, r.name]);
  const staffOpts = (staff || []).map((s) => [s._id, `${s.name} (${s.designation || s.department})`]);

  const save = async (v) => {
    const body = { name: v.name, email: v.email, phone: v.phone, roleId: v.roleId, staffId: v.staffId || undefined, active: v.active !== false };
    if (v.password) body.password = v.password;
    if (v._id) await put(`/school/users/${v._id}`, body); else await post('/school/users', body);
    reload();
  };
  const toggle = async (u) => { await put(`/school/users/${u._id}`, { active: !u.active }); reload(); };
  const signOutAll = async (u) => {
    if (!confirm(`Sign ${u.name} out on every device?`)) return;
    await post(`/school/users/${u._id}/logout-all`); setMsg(`${u.name} signed out everywhere`);
  };

  return (
    <div className="stack">
      <div className="row between">
        <p className="muted" style={{ margin: 0 }}>Staff logins. Teachers can be limited to their own sections; parents log in with their CNIC (see Parent logins).</p>
        <button className="primary" onClick={() => setEdit({ active: true })}>+ Add user</button>
      </div>
      {msg && <div className="alert ok">{msg}</div>}
      <ErrorBox error={error} />
      <DataTable rows={data} columns={[
        { key: 'name', label: 'Name', render: (r) => <><b>{r.name}</b>{r.staffId && <div className="small muted">{r.staffId.name} · {r.staffId.designation}</div>}</> },
        { key: 'email', label: 'Email' },
        { key: 'role', label: 'Role', render: (r) => <Badge tone="brand">{r.role}</Badge> },
        { key: 'sections', label: 'Sections', render: (r) => (r.sectionScopes?.length ? `${r.sectionScopes.length} section(s)` : <span className="muted">All</span>) },
        { key: 'lastLoginAt', label: 'Last login', render: (r) => fmtDate(r.lastLoginAt) },
        { key: 'active', label: 'Status', render: (r) => <Badge tone={r.active ? 'good' : 'bad'}>{r.active ? 'active' : 'disabled'}</Badge> },
        { key: '_a', label: '', render: (r) => (r.role === 'owner' ? null : (
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="sm" onClick={() => setEdit({ ...r, roleId: r.roleId, staffId: r.staffId?._id, password: '' })}>Edit</button>
            <button className="sm" onClick={() => toggle(r)}>{r.active ? 'Disable' : 'Enable'}</button>
            <button className="sm" onClick={() => signOutAll(r)}>Sign out everywhere</button>
          </div>
        )) },
      ]} />
      {edit && (
        <FormModal title={edit._id ? `Edit ${edit.name}` : 'Add user'} initial={edit} onClose={() => setEdit(null)} onSubmit={save} fields={[
          { name: 'name', label: 'Name', required: true },
          { name: 'email', label: 'Email (login)', type: 'email', required: true },
          { name: 'phone', label: 'Phone / WhatsApp' },
          { name: 'roleId', label: 'Role', type: 'select', required: true, options: roleOpts },
          { name: 'staffId', label: 'Linked staff record', type: 'select', options: staffOpts },
          { name: 'password', label: edit._id ? 'Reset password (leave blank to keep)' : 'Password (8+ characters)', type: 'password', required: !edit._id },
        ]} />
      )}
    </div>
  );
}

// ---------------- Roles & permissions ----------------
function RoleEditor({ role, catalog, onClose, onSaved }) {
  const [name, setName] = useState(role.name || '');
  const [perms, setPerms] = useState(new Set(role.permissions || []));
  const [err, setErr] = useState('');
  const all = perms.has('*');
  const toggle = (p) => { const n = new Set(perms); n.has(p) ? n.delete(p) : n.add(p); setPerms(n); };
  const toggleModule = (m, acts) => {
    const n = new Set(perms);
    const keys = acts.map((a) => `${m}.${a}`);
    const on = keys.every((k) => n.has(k));
    keys.forEach((k) => (on ? n.delete(k) : n.add(k)));
    setPerms(n);
  };
  const save = async () => {
    setErr('');
    try {
      const body = { name, permissions: [...perms] };
      if (role._id) await put(`/school/roles/${role._id}`, body); else await post('/school/roles', body);
      onSaved(); onClose();
    } catch (e) { setErr(e.message); }
  };
  return (
    <Modal title={role._id ? `Edit role: ${role.name}` : 'New role'} onClose={onClose} wide footer={<><button onClick={onClose}>Cancel</button><button className="primary" onClick={save} disabled={!name || all}>Save role</button></>}>
      <div className="stack">
        <ErrorBox error={err} />
        {all && <div className="alert info">This role has full access (owner). It can't be edited here.</div>}
        <div className="row">
          <label className="field">Role name<input value={name} onChange={(e) => setName(e.target.value)} disabled={role.builtIn} /></label>
          <span className="muted">{all ? 'All' : perms.size} of {catalog.count} permissions selected</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Module</th><th>Permissions</th></tr></thead>
            <tbody>
              {Object.entries(catalog.modules).map(([m, acts]) => (
                <tr key={m}>
                  <td><label className="check"><input type="checkbox" disabled={all} checked={all || acts.every((a) => perms.has(`${m}.${a}`))} onChange={() => toggleModule(m, acts)} /> <b>{m}</b></label></td>
                  <td>
                    <div className="row">
                      {acts.map((a) => (
                        <label key={a} className="check"><input type="checkbox" disabled={all} checked={all || perms.has(`${m}.${a}`)} onChange={() => toggle(`${m}.${a}`)} /> {a}</label>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}

function Roles({ canRoles }) {
  const { data, error, reload } = useFetch('/school/roles');
  const { data: catalog } = useFetch('/school/permissions');
  const [edit, setEdit] = useState(null);
  return (
    <div className="stack">
      <div className="row between">
        <p className="muted" style={{ margin: 0 }}>{catalog ? `${catalog.count} permissions across ${Object.keys(catalog.modules).length} modules.` : ''} Changing a role updates every user who has it.</p>
        {canRoles && <button className="primary" onClick={() => setEdit({ permissions: [] })}>+ New role</button>}
      </div>
      <ErrorBox error={error} />
      <DataTable rows={data} columns={[
        { key: 'name', label: 'Role', render: (r) => <><b>{r.name}</b>{r.builtIn && <span className="muted small"> · built-in</span>}</> },
        { key: 'permissions', label: 'Permissions', render: (r) => (r.permissions.includes('*') ? <Badge tone="good">full access</Badge> : `${r.permissions.length} permissions`) },
        { key: '_a', label: '', render: (r) => (canRoles && !r.permissions.includes('*') && r.name !== 'parent' ? <button className="sm" onClick={() => setEdit(r)}>Edit permissions</button> : null) },
      ]} />
      {edit && catalog && <RoleEditor role={edit} catalog={catalog} onClose={() => setEdit(null)} onSaved={reload} />}
    </div>
  );
}

// ---------------- Parent logins ----------------
function ParentLogins() {
  const [pw, setPw] = useState('');
  const [res, setRes] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setErr(''); setRes(null); setBusy(true);
    try { setRes(await post('/school/parent-logins', { defaultPassword: pw })); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="card flat stack" style={{ maxWidth: 640 }}>
      <h3>Create parent app logins</h3>
      <p className="muted">One login per family. Parents sign in with the guardian's CNIC and this starting password, and see only their own children. Families without a CNIC, without active students, or that already have a login are skipped.</p>
      <ErrorBox error={err} />
      <label className="field">Starting password (8+ characters)<input type="text" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
      <div><button className="primary" onClick={run} disabled={pw.length < 8 || busy}>{busy ? 'Creating…' : 'Create logins for all families'}</button></div>
      {res && <div className="alert ok">Created {res.created} logins · skipped {res.skipped}</div>}
    </div>
  );
}

// ---------------- Campuses & sessions ----------------
function CampusesSessions() {
  return (
    <div className="grid g2">
      <div>
        <ResourcePage title="Campuses" endpoint="/school/campuses" canDelete={false}
          columns={[{ key: 'name', label: 'Campus', render: (r) => <b>{r.name}</b> }, { key: 'address', label: 'Address' }, { key: 'phone', label: 'Phone' }]}
          fields={[{ name: 'name', label: 'Name', required: true }, { name: 'phone', label: 'Phone' }, { name: 'address', label: 'Address', full: true }]} />
      </div>
      <div>
        <ResourcePage title="Academic sessions" endpoint="/school/sessions" canDelete={false}
          columns={[
            { key: 'name', label: 'Session', render: (r) => <><b>{r.name}</b> {r.current && <Badge tone="good">current</Badge>}</> },
            { key: 'startDate', label: 'Start', render: (r) => fmtDate(r.startDate) },
            { key: 'endDate', label: 'End', render: (r) => fmtDate(r.endDate) },
          ]}
          fields={[{ name: 'name', label: 'Name', required: true, placeholder: '2026-2027' }, { name: 'startDate', label: 'Start', type: 'date' }, { name: 'endDate', label: 'End', type: 'date' }]}
          extraActions={(r, reload) => (!r.current ? <button className="sm" onClick={async () => { await post(`/school/sessions/${r._id}/current`); reload(); }}>Make current</button> : null)} />
      </div>
    </div>
  );
}

// ---------------- Integrations ----------------
function Card({ title, ok, status, children }) {
  return (
    <div className="card flat stack">
      <div className="row between"><h3 style={{ margin: 0 }}>{title}</h3><Badge tone={ok ? 'good' : 'warn'}>{status}</Badge></div>
      <div className="muted small">{children}</div>
    </div>
  );
}

function Integrations() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const load = () => get('/integrations/status').then(setData).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  if (err) return <ErrorBox error={err} />;
  if (!data) return <Loading />;
  const wahaOk = data.waha.configured && data.waha.status === 'WORKING';
  return (
    <div className="stack">
      <div className="row between"><p className="muted" style={{ margin: 0 }}>Setup steps for each service are in the project README (section "Integrations").</p><button className="sm" onClick={load}>Refresh</button></div>
      <div className="grid g2">
        <Card title="AI assistant (Claude)" ok={data.ai.enabled} status={data.ai.enabled ? 'connected' : 'not configured'}>
          Model: {data.ai.model}. Read-only assistant for the owner and parents on web and WhatsApp, plus report-card remarks, circular drafts and the Monday summary.
          {!data.ai.enabled && <> Set <code>ANTHROPIC_API_KEY</code> in <code>server/.env</code> and restart the API.</>}
        </Card>
        <Card title="WhatsApp (WAHA)" ok={wahaOk} status={!data.waha.configured ? 'not configured' : data.waha.status || 'unknown'}>
          Sends absence alerts, fee reminders, receipts, results and circulars from the school's own number.
          {data.waha.me?.id && <> Linked number: <b>{data.waha.me.id.split('@')[0]}</b>.</>}
          {!data.waha.configured ? <> Set <code>WAHA_URL</code> and scan the QR code in the WAHA dashboard.</> : !wahaOk && <> Open the WAHA dashboard and scan the QR code to link the number.</>}
          {data.waha.error && <div className="danger">{data.waha.error}</div>}
        </Card>
        <Card title="Chatwoot (shared inbox)" ok={data.chatwoot.configured} status={data.chatwoot.configured ? 'connected' : 'not configured'}>
          Parents' WhatsApp chats land in one inbox. The EduNest agent bot answers routine questions and hands complaints, leave requests and urgent messages to staff.
          {!data.chatwoot.configured && <> Set <code>CHATWOOT_URL</code>, <code>CHATWOOT_ACCOUNT_ID</code> and <code>CHATWOOT_BOT_TOKEN</code>, then point the agent bot at <code>/api/integrations/chatwoot/bot</code>.</>}
        </Card>
        <Card title="n8n (automations)" ok={data.n8n.configured} status={data.n8n.configured ? 'connected' : 'not configured'}>
          Delivers outbound messages with throttling and runs schedules: monthly fee reminders, daily late fees, the Monday owner summary and WhatsApp inbound routing.
          {!data.n8n.configured && <> Import the workflows from <code>integrations/n8n</code> and set <code>N8N_NOTIFY_WEBHOOK</code>.</>}
        </Card>
      </div>
      <div className="card flat">
        <h3>Message outbox</h3>
        <div className="row">
          {Object.keys(data.outbox).length === 0 && <span className="muted">No messages yet</span>}
          {Object.entries(data.outbox).map(([k, n]) => <span key={k}><Badge>{k}</Badge> {n}</span>)}
        </div>
      </div>
    </div>
  );
}

export default function Settings() {
  const { can } = useAuth();
  const tabs = [
    ['profile', 'School profile'],
    ...(can('settings.users') ? [['users', 'Users'], ['parents', 'Parent logins']] : []),
    ...(can('settings.roles') || can('settings.users') ? [['roles', 'Roles & permissions']] : []),
    ...(can('campuses.view') ? [['campuses', 'Campuses & sessions']] : []),
    ['integrations', 'Integrations'],
  ];
  const [tab, setTab] = useState('profile');
  return (
    <div>
      <PageHead title="Settings" sub="School profile, logins, permissions and integrations." />
      <Tabs value={tab} onChange={setTab} tabs={tabs} />
      {tab === 'profile' && <Profile canEdit={can('settings.edit')} />}
      {tab === 'users' && <Users />}
      {tab === 'roles' && <Roles canRoles={can('settings.roles')} />}
      {tab === 'parents' && <ParentLogins />}
      {tab === 'campuses' && <CampusesSessions />}
      {tab === 'integrations' && <Integrations />}
    </div>
  );
}
