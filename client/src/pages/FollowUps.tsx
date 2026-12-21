import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Search, CalendarClock, Check, RotateCcw, Ban, Pencil, X } from 'lucide-react';
import { api, getErrorMessage, type ApiResult } from '../services/api';

interface FollowUp {
  _id: string; targetType: 'Lead' | 'Customer'; target: string; subject: string; description?: string;
  dueAt: string; assignedPerson: string; status: 'Pending' | 'Completed' | 'Cancelled'; effectiveStatus: string;
  completionNotes?: string; history: Array<{ action: string; at: string; note?: string }>;
}

interface TargetOption { _id: string; fullName: string }
type FollowUpAction = { type: 'complete' | 'reschedule'; item: FollowUp };

const emptyForm = { targetType: 'Lead' as 'Lead' | 'Customer', targetId: '', subject: '', description: '', dueAt: '', assignedPerson: '' };

export function FollowUps() {
  const [items, setItems] = useState<FollowUp[]>([]);
  const [search, setSearch] = useState('');
  const [effectiveStatus, setEffectiveStatus] = useState('');
  const [targetType, setTargetType] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<FollowUp | null>(null);
  const [actionDialog, setActionDialog] = useState<FollowUpAction | null>(null);
  const [actionValue, setActionValue] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [targets, setTargets] = useState<TargetOption[]>([]);
  const [people, setPeople] = useState<TargetOption[]>([]);

  const load = async (overrides: Partial<{ search: string; effectiveStatus: string; targetType: string }> = {}) => {
    const filters = { search, effectiveStatus, targetType, ...overrides };
    setLoading(true); setError(''); setSuccess('');
    try {
      const response = await api.get<ApiResult<FollowUp[]>>('/follow-ups', { params: {
        search: filters.search.trim() || undefined,
        effectiveStatus: filters.effectiveStatus || undefined,
        targetType: filters.targetType || undefined,
        limit: 100,
      } });
      setItems(response.data.data);
      return true;
    } catch (requestError) { setError(getErrorMessage(requestError)); return false; }
    finally { setLoading(false); }
  };

  useEffect(() => {
    api.get<ApiResult<FollowUp[]>>('/follow-ups', { params: { limit: 100 } })
      .then((response) => setItems(response.data.data))
      .catch((requestError) => setError(getErrorMessage(requestError)))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    const loadTargets = async () => {
      try {
        const endpoint = form.targetType === 'Lead' ? '/leads' : '/customers';
        const response = await api.get<ApiResult<TargetOption[]>>(endpoint, { params: { limit: 100 } });
        setTargets(response.data.data);
      } catch (requestError) { setError(getErrorMessage(requestError)); }
    };
    if (dialogOpen) void loadTargets();
  }, [form.targetType, dialogOpen]);

  useEffect(() => {
    if (!dialogOpen) return;
    api.get<ApiResult<{ id: string; name: string }>>('/auth/me').then((response) => {
      const user = response.data.data;
      setPeople([{ _id: user.id, fullName: user.name }]);
      setForm((current) => ({ ...current, assignedPerson: current.assignedPerson || user.id }));
    }).catch((requestError) => setError(getErrorMessage(requestError)));
  }, [dialogOpen]);

  const openCreate = () => { setEditing(null); setForm(emptyForm); setDialogOpen(true); };
  const openEdit = (item: FollowUp) => {
    setEditing(item);
    setForm({ targetType: item.targetType, targetId: item.target, subject: item.subject, description: item.description ?? '', dueAt: item.dueAt.slice(0, 16), assignedPerson: item.assignedPerson });
    setDialogOpen(true);
  };

  const submitFollowUp = async (event: FormEvent) => {
    event.preventDefault(); setError(''); setSuccess('');
    try {
      if (editing) {
        await api.put(`/follow-ups/${editing._id}`, { subject: form.subject, description: form.description, assignedPerson: form.assignedPerson });
      } else {
        await api.post('/follow-ups', { ...form, dueAt: new Date(form.dueAt).toISOString() });
      }
      setDialogOpen(false);
      if (await load()) setSuccess(editing ? 'Follow-up updated.' : 'Follow-up scheduled.');
    } catch (requestError) { setSuccess(''); setError(getErrorMessage(requestError)); }
  };

  const openActionDialog = (type: FollowUpAction['type'], item: FollowUp) => {
    setError(''); setSuccess('');
    setActionValue(type === 'reschedule' ? item.dueAt.slice(0, 16) : item.completionNotes ?? '');
    setActionDialog({ type, item });
  };

  const submitAction = async (event: FormEvent) => {
    event.preventDefault();
    if (!actionDialog) return;
    setError(''); setSuccess('');
    try {
      if (actionDialog.type === 'reschedule') {
        await api.post(`/follow-ups/${actionDialog.item._id}/reschedule`, { dueAt: new Date(actionValue).toISOString() });
      } else {
        await api.post(`/follow-ups/${actionDialog.item._id}/complete`, { completionNotes: actionValue });
      }
      setActionDialog(null);
      if (await load()) setSuccess(actionDialog.type === 'reschedule' ? 'Follow-up rescheduled.' : 'Follow-up completed.');
    } catch (requestError) { setSuccess(''); setError(getErrorMessage(requestError)); }
  };

  const cancel = async (item: FollowUp) => {
    if (!window.confirm(`Cancel follow-up “${item.subject}”?`)) return;
    setError(''); setSuccess('');
    try { await api.post(`/follow-ups/${item._id}/cancel`, {}); if (await load()) setSuccess('Follow-up cancelled.'); }
    catch (requestError) { setSuccess(''); setError(getErrorMessage(requestError)); }
  };

  const formatDate = (value: string) => new Intl.DateTimeFormat('en-KE', { timeZone: 'Africa/Nairobi', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

  return <>
    <div className="page-heading"><div><h1>Follow-ups</h1><p>Schedule and manage customer and lead activity</p></div><button className="button primary" onClick={openCreate}><Plus size={17} />Add follow-up</button></div>
    {error && <div className="alert error">{error}</div>}{success && <div className="alert success">{success}</div>}
    <section className="panel">
      <div className="toolbar">
        <label className="search-field"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void load(); }} placeholder="Search follow-ups" /></label>
        <select value={effectiveStatus} onChange={(event) => { const value = event.target.value; setEffectiveStatus(value); void load({ effectiveStatus: value }); }}><option value="">All views</option><option>Overdue</option><option>Today</option><option>Upcoming</option><option>Completed</option><option>Cancelled</option></select>
        <select value={targetType} onChange={(event) => { const value = event.target.value; setTargetType(value); void load({ targetType: value }); }}><option value="">All targets</option><option>Lead</option><option>Customer</option></select>
      </div>
      {loading ? <div className="loading-state">Loading follow-ups...</div> : items.length === 0 ? <div className="empty-state">No follow-ups match this view.</div> :
        <div className="followup-list">{items.map((item) => <article className="followup-row" key={item._id}><div className="followup-icon"><CalendarClock size={18} /></div><div className="followup-copy"><strong>{item.subject}</strong><span>{item.targetType} follow-up · {formatDate(item.dueAt)}</span>{item.description && <small>{item.description}</small>}</div><span className={`status ${item.effectiveStatus.toLowerCase()}`}>{item.effectiveStatus}</span><div className="row-actions">
          {item.status === 'Pending' && <><button className="icon-button" onClick={() => openEdit(item)} aria-label={`Edit ${item.subject}`}><Pencil size={16} /></button><button className="icon-button" onClick={() => openActionDialog('reschedule', item)} aria-label={`Reschedule ${item.subject}`}><RotateCcw size={16} /></button><button className="icon-button" onClick={() => openActionDialog('complete', item)} aria-label={`Complete ${item.subject}`}><Check size={16} /></button><button className="icon-button danger" onClick={() => void cancel(item)} aria-label={`Cancel ${item.subject}`}><Ban size={16} /></button></>}
        </div></article>)}</div>}
    </section>

    {dialogOpen && <div className="modal-backdrop" role="presentation"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="followup-dialog"><div className="modal-header"><h2 id="followup-dialog">{editing ? 'Edit follow-up' : 'Add follow-up'}</h2><button className="icon-button" onClick={() => setDialogOpen(false)} aria-label="Close"><X size={18} /></button></div><form className="form-grid" onSubmit={submitFollowUp}>
      {!editing && <><label>Target type<select value={form.targetType} onChange={(event) => setForm({ ...form, targetType: event.target.value as 'Lead' | 'Customer', targetId: '' })}><option>Lead</option><option>Customer</option></select></label><label>{form.targetType}<select value={form.targetId} onChange={(event) => setForm({ ...form, targetId: event.target.value })} required><option value="">Select {form.targetType.toLowerCase()}</option>{targets.map((target) => <option key={target._id} value={target._id}>{target.fullName}</option>)}</select></label></>}
      <label className="full-width">Subject<input value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} required /></label><label className="full-width">Description<textarea rows={3} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
      {!editing && <label>Date and time<input type="datetime-local" value={form.dueAt} onChange={(event) => setForm({ ...form, dueAt: event.target.value })} required /></label>}<label>{editing ? 'Assigned person' : 'Assigned person'}<select value={form.assignedPerson} onChange={(event) => setForm({ ...form, assignedPerson: event.target.value })} required>{people.map((person) => <option key={person._id} value={person._id}>{person.fullName}</option>)}</select></label>
      <div className="modal-actions full-width"><button type="button" className="button secondary" onClick={() => setDialogOpen(false)}>Cancel</button><button type="submit" className="button primary">{editing ? 'Save changes' : 'Schedule follow-up'}</button></div>
    </form></section></div>}
    {actionDialog && <div className="modal-backdrop" role="presentation"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="followup-action-title"><div className="modal-header"><h2 id="followup-action-title">{actionDialog.type === 'reschedule' ? 'Reschedule follow-up' : 'Complete follow-up'}</h2><button className="icon-button" onClick={() => setActionDialog(null)} aria-label="Close"><X size={18} /></button></div><form className="form-grid" onSubmit={submitAction}>
      {actionDialog.type === 'reschedule' ? <label className="full-width">New date and time<input type="datetime-local" value={actionValue} onChange={(event) => setActionValue(event.target.value)} required /></label> : <label className="full-width">Completion notes<textarea rows={4} value={actionValue} onChange={(event) => setActionValue(event.target.value)} /></label>}
      <div className="modal-actions full-width"><button type="button" className="button secondary" onClick={() => setActionDialog(null)}>Cancel</button><button type="submit" className="button primary">{actionDialog.type === 'reschedule' ? 'Reschedule follow-up' : 'Complete follow-up'}</button></div>
    </form></section></div>}
  </>;
}
