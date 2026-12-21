import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Search, Eye, Pencil, Trash2, X, Columns3, List } from 'lucide-react';
import { api, getErrorMessage, type ApiResult } from '../services/api';

interface Lead {
  _id: string; fullName: string; companyName?: string; email?: string; phone?: string;
  location?: string; country: string; source: string; requestedService: string;
  projectDescription: string; estimatedBudgetKes?: number; status: string; priority: string;
  nextFollowUpAt?: string; notes?: string; stageHistory: Array<{ from: string; to: string; changedAt: string }>;
}

const stages = ['New', 'Contacted', 'Qualified', 'Proposal Sent', 'Negotiation', 'Won', 'Lost'] as const;
const sources = ['Website', 'WhatsApp', 'Facebook', 'Instagram', 'TikTok', 'Referral', 'Direct Contact', 'Email', 'Other'];
const priorities = ['Low', 'Medium', 'High'];

const emptyForm = {
  fullName: '', companyName: '', email: '', phone: '', location: '', country: 'Kenya',
  source: 'Website', requestedService: '', projectDescription: '', estimatedBudgetKes: '' as string | number,
  status: 'New', priority: 'Medium', nextFollowUpAt: '', notes: '',
};

export function Leads() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [source, setSource] = useState('');
  const [priority, setPriority] = useState('');
  const [view, setView] = useState<'list' | 'board'>('board');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [detail, setDetail] = useState<Lead | null>(null);
  const [editing, setEditing] = useState<Lead | null>(null);
  const [form, setForm] = useState(emptyForm);

  const load = async (overrides: Partial<{ search: string; status: string; source: string; priority: string }> = {}) => {
    const filters = { search, status, source, priority, ...overrides };
    setLoading(true); setError(''); setSuccess('');
    try {
      const response = await api.get<ApiResult<Lead[]>>('/leads', { params: {
        search: filters.search.trim() || undefined,
        status: filters.status || undefined,
        source: filters.source || undefined,
        priority: filters.priority || undefined,
        limit: 100,
      } });
      setLeads(response.data.data);
      return true;
    } catch (requestError) { setError(getErrorMessage(requestError)); return false; }
    finally { setLoading(false); }
  };

  useEffect(() => {
    api.get<ApiResult<Lead[]>>('/leads', { params: { limit: 100 } })
      .then((response) => setLeads(response.data.data))
      .catch((requestError) => setError(getErrorMessage(requestError)))
      .finally(() => setLoading(false));
  }, []);

  const openCreate = () => { setEditing(null); setForm(emptyForm); setDialogOpen(true); };
  const openEdit = (lead: Lead) => {
    setDetail(null);
    setEditing(lead); setForm({
      fullName: lead.fullName, companyName: lead.companyName ?? '', email: lead.email ?? '', phone: lead.phone ?? '',
      location: lead.location ?? '', country: lead.country, source: lead.source, requestedService: lead.requestedService,
      projectDescription: lead.projectDescription ?? '', estimatedBudgetKes: lead.estimatedBudgetKes ?? '',
      status: lead.status, priority: lead.priority, nextFollowUpAt: lead.nextFollowUpAt ? lead.nextFollowUpAt.slice(0, 16) : '', notes: lead.notes ?? '',
    }); setDialogOpen(true);
  };

  const payloadFromForm = () => ({
    ...form,
    estimatedBudgetKes: form.estimatedBudgetKes === '' ? undefined : Number(form.estimatedBudgetKes),
    nextFollowUpAt: form.nextFollowUpAt || undefined,
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError(''); setSuccess('');
    try {
      if (editing) await api.put(`/leads/${editing._id}`, payloadFromForm());
      else await api.post('/leads', payloadFromForm());
      setDialogOpen(false);
      if (await load()) setSuccess(editing ? 'Lead updated.' : 'Lead created.');
    } catch (requestError) { setSuccess(''); setError(getErrorMessage(requestError)); }
  };

  const removeLead = async (lead: Lead) => {
    if (!window.confirm(`Delete ${lead.fullName}? This cannot be undone.`)) return;
    setError(''); setSuccess('');
    try { await api.delete(`/leads/${lead._id}`); if (await load()) setSuccess('Lead deleted.'); }
    catch (requestError) { setSuccess(''); setError(getErrorMessage(requestError)); }
  };

  const moveLead = async (lead: Lead, nextStatus: Lead['status']) => {
    setError(''); setSuccess('');
    try {
      await api.put(`/leads/${lead._id}`, {
        fullName: lead.fullName, companyName: lead.companyName ?? '', email: lead.email ?? '', phone: lead.phone ?? '',
        location: lead.location ?? '', country: lead.country, source: lead.source, requestedService: lead.requestedService,
        projectDescription: lead.projectDescription ?? '', estimatedBudgetKes: lead.estimatedBudgetKes,
        status: nextStatus, priority: lead.priority, nextFollowUpAt: lead.nextFollowUpAt, notes: lead.notes ?? '',
      });
      if (await load()) setSuccess(`Lead moved to ${nextStatus}.`);
    } catch (requestError) { setSuccess(''); setError(getErrorMessage(requestError)); }
  };

  const convertLead = async (lead: Lead) => {
    if (!window.confirm(`Convert ${lead.fullName} to a customer?`)) return;
    try {
      await api.post(`/leads/${lead._id}/convert`, { createCustomer: true });
      setDetail(null); if (await load()) setSuccess('Lead converted to customer.');
    } catch (requestError) { setSuccess(''); setError(getErrorMessage(requestError)); }
  };

  const formatKes = (value?: number) => value === undefined ? '-' : new Intl.NumberFormat('en-KE', { style: 'currency', currency: 'KES', maximumFractionDigits: 0 }).format(value);

  return <>
    <div className="page-heading"><div><h1>Leads</h1><p>Pipeline, qualification and follow-up</p></div><button className="button primary" onClick={openCreate}><Plus size={17} />Add lead</button></div>
    {error && <div className="alert error">{error}</div>}{success && <div className="alert success">{success}</div>}
    <section className="panel">
      <div className="toolbar lead-toolbar">
        <label className="search-field"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void load(); }} placeholder="Search leads" /></label>
        <select value={status} onChange={(event) => { const value = event.target.value; setStatus(value); void load({ status: value }); }}><option value="">All stages</option>{stages.map((stage) => <option key={stage}>{stage}</option>)}</select>
        <select value={source} onChange={(event) => { const value = event.target.value; setSource(value); void load({ source: value }); }}><option value="">All sources</option>{sources.map((item) => <option key={item}>{item}</option>)}</select>
        <select value={priority} onChange={(event) => { const value = event.target.value; setPriority(value); void load({ priority: value }); }}><option value="">All priorities</option>{priorities.map((item) => <option key={item}>{item}</option>)}</select>
        <div className="view-toggle" aria-label="Lead view">
          <button className={view === 'board' ? 'active' : ''} onClick={() => setView('board')} aria-label="Pipeline board"><Columns3 size={16} /></button>
          <button className={view === 'list' ? 'active' : ''} onClick={() => setView('list')} aria-label="Lead list"><List size={16} /></button>
        </div>
      </div>
      {loading ? <div className="loading-state">Loading leads...</div> : leads.length === 0 ? <div className="empty-state">No leads match this view.</div> : view === 'board' ?
        <div className="kanban">{stages.map((stage) => <section className="kanban-column" key={stage}><header><h2>{stage}</h2><span>{leads.filter((lead) => lead.status === stage).length}</span></header><div>
          {leads.filter((lead) => lead.status === stage).map((lead) => <article className="lead-card" key={lead._id}><button className="lead-card-main" onClick={() => setDetail(lead)}><strong>{lead.fullName}</strong><span>{lead.requestedService}</span><small>{formatKes(lead.estimatedBudgetKes)}</small></button><div className="lead-card-actions">
            <select aria-label={`Move ${lead.fullName}`} value="" onChange={(event) => { if (event.target.value) void moveLead(lead, event.target.value); }}><option value="">Move to...</option>{stages.filter((item) => item !== stage).map((item) => <option key={item}>{item}</option>)}</select>
          </div></article>)}
        </div></section>)}</div> :
        <div className="table-wrap"><table><thead><tr><th>Lead</th><th>Service</th><th>Stage</th><th>Priority</th><th>Budget</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{leads.map((lead) => <tr key={lead._id}><td><strong>{lead.fullName}</strong><small>{lead.companyName || lead.email || lead.phone || 'No contact'}</small></td><td>{lead.requestedService}</td><td><span className="status">{lead.status}</span></td><td>{lead.priority}</td><td>{formatKes(lead.estimatedBudgetKes)}</td><td><div className="row-actions"><button className="icon-button" onClick={() => setDetail(lead)} aria-label={`View ${lead.fullName}`}><Eye size={16} /></button><button className="icon-button" onClick={() => openEdit(lead)} aria-label={`Edit ${lead.fullName}`}><Pencil size={16} /></button><button className="icon-button danger" onClick={() => void removeLead(lead)} aria-label={`Delete ${lead.fullName}`}><Trash2 size={16} /></button></div></td></tr>)}</tbody></table></div>}
    </section>

    {dialogOpen && <div className="modal-backdrop" role="presentation"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="lead-dialog"><div className="modal-header"><h2 id="lead-dialog">{editing ? 'Edit lead' : 'Add lead'}</h2><button className="icon-button" onClick={() => setDialogOpen(false)} aria-label="Close"><X size={18} /></button></div><form className="form-grid" onSubmit={submit}>
      <label>Full name<input value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} required /></label><label>Company name<input value={form.companyName} onChange={(event) => setForm({ ...form, companyName: event.target.value })} /></label>
      <label>Email<input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label><label>Phone<input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label>
      <label>Location<input value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} /></label><label>Country<input value={form.country} onChange={(event) => setForm({ ...form, country: event.target.value })} required /></label>
      <label>Source<select value={form.source} onChange={(event) => setForm({ ...form, source: event.target.value })}>{sources.map((item) => <option key={item}>{item}</option>)}</select></label><label>Requested service<input value={form.requestedService} onChange={(event) => setForm({ ...form, requestedService: event.target.value })} required /></label>
      <label>Stage<select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>{stages.map((item) => <option key={item}>{item}</option>)}</select></label><label>Priority<select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>{priorities.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label>Estimated budget (KES)<input type="number" min="0" value={form.estimatedBudgetKes} onChange={(event) => setForm({ ...form, estimatedBudgetKes: event.target.value })} /></label><label>Next follow-up<input type="datetime-local" value={form.nextFollowUpAt} onChange={(event) => setForm({ ...form, nextFollowUpAt: event.target.value })} /></label>
      <label className="full-width">Project description<textarea rows={4} value={form.projectDescription} onChange={(event) => setForm({ ...form, projectDescription: event.target.value })} /></label><label className="full-width">Notes<textarea rows={3} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></label>
      <div className="modal-actions full-width"><button type="button" className="button secondary" onClick={() => setDialogOpen(false)}>Cancel</button><button type="submit" className="button primary">{editing ? 'Save changes' : 'Create lead'}</button></div>
    </form></section></div>}

    {detail && <div className="modal-backdrop" role="presentation"><section className="modal lead-detail" role="dialog" aria-modal="true" aria-labelledby="lead-detail-title"><div className="modal-header"><h2 id="lead-detail-title">{detail.fullName}</h2><button className="icon-button" onClick={() => setDetail(null)} aria-label="Close"><X size={18} /></button></div><div className="detail-grid"><div><span>Stage</span><strong>{detail.status}</strong></div><div><span>Priority</span><strong>{detail.priority}</strong></div><div><span>Budget</span><strong>{formatKes(detail.estimatedBudgetKes)}</strong></div><div><span>Source</span><strong>{detail.source}</strong></div><div className="full-width"><span>Service</span><strong>{detail.requestedService}</strong></div><div className="full-width"><span>Description</span><p>{detail.projectDescription || 'No description provided.'}</p></div></div><div className="modal-actions"><button className="button secondary" onClick={() => openEdit(detail)}>Edit lead</button>{detail.status === 'Won' && <button className="button primary" onClick={() => void convertLead(detail)}>Convert to customer</button>}</div></section></div>}
  </>;
}
