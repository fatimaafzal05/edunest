import { put, fmtDate } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useFetch, ResourcePage, Badge } from '../components/ui.jsx';

export default function Tasks() {
  const { can } = useAuth();
  const canUsers = can('settings.users');
  const { data: users } = useFetch(canUsers ? '/school/users' : null);

  const fields = [
    { name: 'title', label: 'Task', required: true, full: true },
    { name: 'description', label: 'Details', type: 'textarea', full: true },
    ...(canUsers ? [{ name: 'assignedTo', label: 'Assign to', type: 'select', options: (users || []).filter((u) => u.active).map((u) => [u._id, `${u.name} (${u.role})`]) }] : []),
    { name: 'dueDate', label: 'Due date', type: 'date' },
    { name: 'priority', label: 'Priority', type: 'select', options: [['low', 'Low'], ['normal', 'Normal'], ['high', 'High']] },
    { name: 'status', label: 'Status', type: 'select', options: [['open', 'Open'], ['in_progress', 'In progress'], ['done', 'Done']] },
  ];

  // Populated refs come back as objects; send ids only.
  const toPayload = (v) => {
    const out = { ...v };
    if (out.assignedTo && typeof out.assignedTo === 'object') out.assignedTo = out.assignedTo._id;
    if (!out.assignedTo) delete out.assignedTo;
    delete out.createdBy;
    return out;
  };

  return (
    <ResourcePage
      title="Tasks"
      sub="Delegate admin work and track it to completion."
      endpoint="/tasks"
      fields={fields}
      toPayload={toPayload}
      canCreate={can('tasks.create')}
      canEdit={can('tasks.edit')}
      columns={[
        { key: 'title', label: 'Task', render: (r) => <><b>{r.title}</b>{r.description && <div className="small muted">{r.description}</div>}</> },
        { key: 'assignedTo', label: 'Assigned to', render: (r) => r.assignedTo?.name || <span className="muted">Unassigned</span> },
        { key: 'dueDate', label: 'Due', render: (r) => {
          const overdue = r.dueDate && r.status !== 'done' && new Date(r.dueDate) < new Date();
          return <span className={overdue ? 'danger' : ''}>{fmtDate(r.dueDate)}{overdue ? ' · overdue' : ''}</span>;
        } },
        { key: 'priority', label: 'Priority', render: (r) => <Badge tone={r.priority === 'high' ? 'bad' : r.priority === 'low' ? '' : 'brand'}>{r.priority}</Badge> },
        { key: 'status', label: 'Status', render: (r) => <Badge>{r.status}</Badge> },
      ]}
      extraActions={(r, reload) => (r.status !== 'done' && can('tasks.edit')
        ? <button className="sm" onClick={async () => { await put(`/tasks/${r._id}`, { status: 'done', completedAt: new Date() }); reload(); }}>Mark done</button>
        : null)}
    />
  );
}
