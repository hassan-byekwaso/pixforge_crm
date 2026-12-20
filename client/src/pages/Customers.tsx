import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Search, Pencil, Trash2, X } from 'lucide-react';
import { api, getErrorMessage, type ApiResult } from '../services/api';

interface Customer {
  _id: string; fullName: string; companyName?: string; email?: string; phone?: string;
  whatsapp?: string; location?: string; country: string; customerType: string; sourcePlatform: string;
  status: 'Active' | 'Inactive'; notes?: string; tags: string[];
}

const emptyForm = {
  fullName: '', companyName: '', email: '', phone: '', whatsapp: '', location: '', country: 'Kenya',
  customerType: 'Potential customer', sourcePlatform: 'Manual', status: 'Active', notes: '', tags: [] as string[],
};

export function Customers() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true); setError('');
    try {
      const response = await api.get<ApiResult<Customer[]>>('/customers', { params: { search, status, limit: 100 } });
      setCustomers(response.data.data);
    } catch (requestError) { setError(getErrorMessage(requestError)); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    api.get<ApiResult<Customer[]>>('/customers', { params: { status, limit: 100 } })
      .then((response) => setCustomers(response.data.data))
      .catch((requestError) => setError(getErrorMessage(requestError)))
      .finally(() => setLoading(false));
  }, [status]);

  const openCreate = () => { setEditing(null); setForm(emptyForm); setDialogOpen(true); };
  const openEdit = (customer: Customer) => {
    setEditing(customer);
    setForm({
      fullName: customer.fullName, companyName: customer.companyName ?? '', email: customer.email ?? '', phone: customer.phone ?? '',
      whatsapp: customer.whatsapp ?? '', location: customer.location ?? '', country: customer.country,
      customerType: customer.customerType, sourcePlatform: customer.sourcePlatform, status: customer.status,
      notes: customer.notes ?? '', tags: customer.tags ?? [],
    });
    setDialogOpen(true);
  };

  const submitCustomer = async (event: FormEvent) => {
    event.preventDefault(); setError('');
    try {
      if (editing) await api.put(`/customers/${editing._id}`, form);
      else await api.post('/customers', form);
      setDialogOpen(false); await load();
    } catch (requestError) { setError(getErrorMessage(requestError)); }
  };

  const removeCustomer = async (customer: Customer) => {
    if (!window.confirm(`Delete ${customer.fullName}? This action cannot be undone.`)) return;
    try { await api.delete(`/customers/${customer._id}`); await load(); }
    catch (requestError) { setError(getErrorMessage(requestError)); }
  };

  return <>
    <div className="page-heading"><div><h1>Customers</h1><p>Manage customer records and contact details</p></div><button className="button primary" onClick={openCreate}><Plus size={17} />Add customer</button></div>
    {error && <div className="alert error">{error}</div>}
    <section className="panel">
      <div className="toolbar">
        <label className="search-field"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void load(); }} placeholder="Search customers" /></label>
        <select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option><option>Active</option><option>Inactive</option></select>
      </div>
      {loading ? <div className="loading-state">Loading customers...</div> : customers.length === 0 ? <div className="empty-state">No customer records match this view.</div> :
        <div className="table-wrap"><table><thead><tr><th>Customer</th><th>Contact</th><th>Type</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>
          {customers.map((customer) => <tr key={customer._id}><td><strong>{customer.fullName}</strong>{customer.companyName && <small>{customer.companyName}</small>}</td><td><span>{customer.email || customer.phone || 'Not provided'}</span></td><td>{customer.customerType}</td><td><span className={`status ${customer.status.toLowerCase()}`}>{customer.status}</span></td><td><div className="row-actions"><button className="icon-button" onClick={() => openEdit(customer)} aria-label={`Edit ${customer.fullName}`}><Pencil size={16} /></button><button className="icon-button danger" onClick={() => void removeCustomer(customer)} aria-label={`Delete ${customer.fullName}`}><Trash2 size={16} /></button></div></td></tr>)}
        </tbody></table></div>}
    </section>

    {dialogOpen && <div className="modal-backdrop" role="presentation"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="customer-dialog-title">
      <div className="modal-header"><div><h2 id="customer-dialog-title">{editing ? 'Edit customer' : 'Add customer'}</h2></div><button className="icon-button" onClick={() => setDialogOpen(false)} aria-label="Close"><X size={18} /></button></div>
      <form className="form-grid" onSubmit={submitCustomer}>
        <label>Full name<input value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} required /></label>
        <label>Company name<input value={form.companyName} onChange={(event) => setForm({ ...form, companyName: event.target.value })} /></label>
        <label>Email<input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
        <label>Phone<input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label>
        <label>WhatsApp<input value={form.whatsapp} onChange={(event) => setForm({ ...form, whatsapp: event.target.value })} /></label>
        <label>Location<input value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} /></label>
        <label>Country<input value={form.country} onChange={(event) => setForm({ ...form, country: event.target.value })} required /></label>
        <label>Customer type<select value={form.customerType} onChange={(event) => setForm({ ...form, customerType: event.target.value })}><option>Individual</option><option>Business</option><option>Returning customer</option><option>Potential customer</option></select></label>
        <label>Source platform<input value={form.sourcePlatform} onChange={(event) => setForm({ ...form, sourcePlatform: event.target.value })} required /></label>
        <label>Status<select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as 'Active' | 'Inactive' })}><option>Active</option><option>Inactive</option></select></label>
        <label className="full-width">Notes<textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} rows={4} /></label>
        <div className="modal-actions full-width"><button type="button" className="button secondary" onClick={() => setDialogOpen(false)}>Cancel</button><button type="submit" className="button primary">{editing ? 'Save changes' : 'Create customer'}</button></div>
      </form>
    </section></div>}
  </>;
}
