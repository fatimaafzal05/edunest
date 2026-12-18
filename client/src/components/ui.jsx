import { useCallback, useEffect, useState } from 'react';
import { get, post, put, del } from '../api.js';

export function useFetch(path, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    if (!path) { setLoading(false); return; }
    setLoading(true);
    try { setData(await get(path)); setError(''); } catch (e) { setError(e.message); } finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps]);
  useEffect(() => { load(); }, [load]);
  return { data, error, loading, reload: load, setData };
}

export function PageHead({ title, sub, children }) {
  return (
    <div className="page-head">
      <div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
      <div className="row">{children}</div>
    </div>
  );
}

export function Modal({ title, onClose, children, footer, wide }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head"><h2>{title}</h2><button className="ghost" onClick={onClose} aria-label="Close">✕</button></div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export const ErrorBox = ({ error }) => (error ? <div className="alert" role="alert">{error}</div> : null);
export const Loading = () => <div className="empty">Loading…</div>;

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map(([k, label]) => <button key={k} role="tab" aria-selected={value === k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>{label}</button>)}
    </div>
  );
}

export function Stat({ label, value, sub }) {
  return <div className="stat"><div className="label">{label}</div><div className="value">{value}</div>{sub && <div className="sub">{sub}</div>}</div>;
}

const STATUS_TONE = {
  paid: 'good', active: 'good', confirmed: 'good', sent: 'good', done: 'good', admitted: 'good', Pass: 'good', open: 'brand', new: 'brand',
  partial: 'warn', pending_review: 'warn', in_progress: 'warn', contacted: 'warn', test_scheduled: 'warn', queued: 'warn', logged: 'warn', unpaid: 'bad',
  failed: 'bad', rejected: 'bad', withdrawn: 'bad', void: '', Fail: 'bad', high: 'bad', closed: '',
};
export const Badge = ({ children, tone }) => <span className={`badge ${tone ?? STATUS_TONE[children] ?? ''}`}>{String(children ?? '').replace(/_/g, ' ')}</span>;

/** columns: [{ key, label, render?(row), num? }] */
export function DataTable({ columns, rows, empty = 'Nothing here yet', onRow }) {
  if (!rows) return <Loading />;
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{columns.map((c) => <th key={c.key || c.label} className={c.num ? 'num' : ''}>{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={columns.length} className="empty">{empty}</td></tr>}
          {rows.map((r, i) => (
            <tr key={r._id || i} onClick={onRow ? () => onRow(r) : undefined} style={onRow ? { cursor: 'pointer' } : undefined}>
              {columns.map((c) => <td key={c.key || c.label} className={c.num ? 'num' : ''}>{c.render ? c.render(r) : r[c.key]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Generic form field from a spec: { name, label, type, options:[[v,l]], required, full } */
export function Field({ f, value, onChange }) {
  const set = (v) => onChange(f.name, v);
  let input;
  if (f.type === 'select') {
    input = (
      <select value={value ?? ''} onChange={(e) => set(e.target.value)} required={f.required}>
        <option value="">Select…</option>
        {f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    );
  } else if (f.type === 'textarea') {
    input = <textarea value={value ?? ''} onChange={(e) => set(e.target.value)} required={f.required} />;
  } else if (f.type === 'checkbox') {
    return <label className={`check ${f.full ? 'full' : ''}`}><input type="checkbox" checked={!!value} onChange={(e) => set(e.target.checked)} /> {f.label}</label>;
  } else {
    const v = f.type === 'date' && value ? String(value).slice(0, 10) : value ?? '';
    input = <input type={f.type || 'text'} value={v} onChange={(e) => set(f.type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)} required={f.required} placeholder={f.placeholder} />;
  }
  return <label className={`field ${f.full ? 'full' : ''}`}>{f.label}{input}</label>;
}

export function FormModal({ title, fields, initial = {}, onSubmit, onClose, children, wide }) {
  const [v, setV] = useState(initial);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const change = (k, val) => setV((p) => ({ ...p, [k]: val }));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { await onSubmit(v); onClose(); } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={title} onClose={onClose} wide={wide}>
      <form onSubmit={submit} className="stack">
        <ErrorBox error={err} />
        <div className="form-grid">{fields.map((f) => <Field key={f.name} f={f} value={v[f.name]} onChange={change} />)}</div>
        {children?.(v, change)}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" onClick={onClose}>Cancel</button>
          <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}

/** List + create/edit/delete page for simple collections. */
export function ResourcePage({ title, sub, endpoint, columns, fields, canCreate = true, canEdit = true, canDelete = false, toPayload = (x) => x, filters, extraActions }) {
  const [q, setQ] = useState('');
  const { data, error, reload } = useFetch(`${endpoint}${q ? `?q=${encodeURIComponent(q)}` : ''}`, [q]);
  const [editing, setEditing] = useState(null);
  const save = async (v) => {
    const body = toPayload(v);
    if (v._id) await put(`${endpoint}/${v._id}`, body); else await post(endpoint, body);
    reload();
  };
  const remove = async (row) => {
    if (!confirm('Delete this record? This cannot be undone.')) return;
    await del(`${endpoint}/${row._id}`); reload();
  };
  const cols = [...columns];
  if (canEdit || canDelete || extraActions) {
    cols.push({
      key: '_actions', label: '', render: (r) => (
        <div className="row" style={{ justifyContent: 'flex-end' }} onClick={(e) => e.stopPropagation()}>
          {extraActions?.(r, reload)}
          {canEdit && <button className="sm" onClick={() => setEditing(Object.fromEntries(Object.entries(r).map(([k, val]) => [k, val && typeof val === 'object' && !Array.isArray(val) && val._id ? val._id : val])))}>Edit</button>}
          {canDelete && <button className="sm danger" onClick={() => remove(r)}>Delete</button>}
        </div>
      ),
    });
  }
  return (
    <div>
      <PageHead title={title} sub={sub}>
        {filters}
        <input placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
        {canCreate && <button className="primary" onClick={() => setEditing({})}>+ Add</button>}
      </PageHead>
      <ErrorBox error={error} />
      <DataTable columns={cols} rows={data} />
      {editing && <FormModal title={editing._id ? `Edit` : `Add`} fields={fields} initial={editing} onSubmit={save} onClose={() => setEditing(null)} />}
    </div>
  );
}

export function useClasses() {
  const { data } = useFetch('/classes');
  return data || [];
}

export function ClassPicker({ classes, classId, section, onChange, allowAllSections = true, requireSection }) {
  const cls = classes.find((c) => c._id === classId);
  return (
    <>
      <select value={classId || ''} onChange={(e) => onChange(e.target.value, '')} aria-label="Class">
        <option value="">Select class…</option>
        {classes.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
      </select>
      {cls?.sections?.length > 0 && (
        <select value={section || ''} onChange={(e) => onChange(classId, e.target.value)} aria-label="Section">
          {allowAllSections && !requireSection && <option value="">All sections</option>}
          {requireSection && <option value="">Section…</option>}
          {cls.sections.map((s) => <option key={s.name} value={s.name}>Section {s.name}</option>)}
        </select>
      )}
    </>
  );
}

export function printNow() { setTimeout(() => window.print(), 50); }
