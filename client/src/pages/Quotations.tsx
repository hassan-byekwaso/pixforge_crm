import { useEffect, useState, type FormEvent } from 'react';
import { Ban, Check, Pencil, Plus, Printer, Send, X } from 'lucide-react';
import { api, getErrorMessage, type ApiResult } from '../services/api';

interface Quotation {
  _id: string; reference: string; customer: string | { _id?: string; fullName: string }; expiryDate: string;
  status: string; subtotal: number; taxAmount: number; total: number; serviceDescription: string;
  taxEnabled: boolean; taxRate: number;
  lineItems: Array<{ description: string; quantity: number; unitPrice: number; discount: number; lineTotal: number }>;
}

interface Customer { _id: string; fullName: string }

export function Quotations() {
  const [items, setItems] = useState<Quotation[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [editing, setEditing] = useState<Quotation | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [open, setOpen] = useState(false);
  const [customer, setCustomer] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [serviceDescription, setServiceDescription] = useState('');
  const [taxEnabled, setTaxEnabled] = useState(false);
  const [taxRate, setTaxRate] = useState(0);
  const [lineItems, setLineItems] = useState([{ description: '', quantity: 1, unitPrice: 0, discount: 0 }]);

  const load = async () => {
    setError('');
    try {
      const [quotationResponse, customerResponse] = await Promise.all([
        api.get<ApiResult<Quotation[]>>('/quotations', { params: { limit: 100 } }),
        api.get<ApiResult<Customer[]>>('/customers', { params: { limit: 100 } }),
      ]);
      setItems(quotationResponse.data.data);
      setCustomers(customerResponse.data.data);
      return true;
    } catch (requestError) { setError(getErrorMessage(requestError)); return false; }
  };

  useEffect(() => {
    Promise.all([
      api.get<ApiResult<Quotation[]>>('/quotations', { params: { limit: 100 } }),
      api.get<ApiResult<Customer[]>>('/customers', { params: { limit: 100 } }),
    ]).then(([quotationResponse, customerResponse]) => {
      setItems(quotationResponse.data.data);
      setCustomers(customerResponse.data.data);
    }).catch((requestError) => setError(getErrorMessage(requestError)));
  }, []);

  const updateStatus = async (quotation: Quotation, status: 'Sent' | 'Accepted' | 'Rejected') => {
    setError(''); setSuccess('');
    try {
      await api.put(`/quotations/${quotation._id}`, { status });
      if (await load()) setSuccess(`Quotation marked ${status}.`);
    } catch (requestError) { setError(getErrorMessage(requestError)); }
  };

  const openCreate = () => {
    setEditing(null); setCustomer(''); setExpiryDate(''); setServiceDescription(''); setTaxEnabled(false); setTaxRate(0);
    setLineItems([{ description: '', quantity: 1, unitPrice: 0, discount: 0 }]); setOpen(true);
  };

  const openEdit = (quotation: Quotation) => {
    setEditing(quotation); setExpiryDate(quotation.expiryDate.slice(0, 10)); setServiceDescription(quotation.serviceDescription);
    setTaxEnabled(quotation.taxEnabled); setTaxRate(quotation.taxRate);
    setLineItems(quotation.lineItems.map(({ description, quantity, unitPrice, discount }) => ({ description, quantity, unitPrice, discount })));
    setOpen(true);
  };

  const remove = async (quotation: Quotation) => {
    if (!window.confirm(`Delete draft quotation ${quotation.reference}? This cannot be undone.`)) return;
    setError(''); setSuccess('');
    try {
      await api.delete(`/quotations/${quotation._id}`);
      if (await load()) setSuccess('Draft quotation deleted.');
    } catch (requestError) { setSuccess(''); setError(getErrorMessage(requestError)); }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(''); setSuccess('');
    try {
      const payload = { expiryDate: new Date(expiryDate).toISOString(), serviceDescription, lineItems, taxEnabled, taxRate };
      if (editing) await api.put(`/quotations/${editing._id}`, payload);
      else await api.post('/quotations', { ...payload, customer });
      setOpen(false);
      if (await load()) setSuccess(editing ? 'Quotation updated.' : 'Quotation created.');
    } catch (requestError) { setSuccess(''); setError(getErrorMessage(requestError)); }
  };

  const kes = (value: number) => new Intl.NumberFormat('en-KE', { style: 'currency', currency: 'KES', maximumFractionDigits: 2 }).format(value);

  return <>
    <div className="page-heading"><div><h1>Quotations</h1><p>KES proposals and print-ready records</p></div><button className="button primary" onClick={openCreate}><Plus size={17} />Create quotation</button></div>
    {error && <div className="alert error">{error}</div>}{success && <div className="alert success">{success}</div>}
    <section className="panel">{items.length === 0 ? <div className="empty-state">No quotations yet.</div> : <div className="table-wrap"><table><thead><tr><th>Reference</th><th>Customer</th><th>Status</th><th>Total</th><th>Expiry</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{items.map((quotation) => <tr key={quotation._id}><td><strong>{quotation.reference}</strong></td><td>{typeof quotation.customer === 'string' ? quotation.customer : quotation.customer.fullName}</td><td><span className="status">{quotation.status}</span></td><td>{kes(quotation.total)}</td><td>{new Date(quotation.expiryDate).toLocaleDateString('en-KE', { timeZone: 'Africa/Nairobi' })}</td><td><div className="row-actions">{quotation.status === 'Draft' && <><button className="icon-button" onClick={() => openEdit(quotation)} aria-label={`Edit ${quotation.reference}`} title="Edit quotation"><Pencil size={16} /></button><button className="icon-button" onClick={() => void updateStatus(quotation, 'Sent')} aria-label={`Mark ${quotation.reference} sent`} title="Mark Sent"><Send size={16} /></button><button className="icon-button danger" onClick={() => void remove(quotation)} aria-label={`Delete ${quotation.reference}`} title="Delete draft"><X size={16} /></button></>}{quotation.status === 'Sent' && <><button className="icon-button" onClick={() => void updateStatus(quotation, 'Accepted')} aria-label={`Mark ${quotation.reference} accepted`} title="Mark Accepted"><Check size={16} /></button><button className="icon-button" onClick={() => void updateStatus(quotation, 'Rejected')} aria-label={`Mark ${quotation.reference} rejected`} title="Mark Rejected"><Ban size={16} /></button></>}{quotation.status === 'Draft' && <button className="icon-button" onClick={() => window.print()} aria-label={`Print ${quotation.reference}`} title="Print quotation"><Printer size={16} /></button>}{quotation.status !== 'Draft' && quotation.status !== 'Sent' && <button className="icon-button" onClick={() => window.print()} aria-label={`Print ${quotation.reference}`} title="Print quotation"><Printer size={16} /></button>}</div></td></tr>)}</tbody></table></div>}</section>

    {open && <div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="quotation-dialog-title"><div className="modal-header"><h2 id="quotation-dialog-title">{editing ? 'Edit draft quotation' : 'Create quotation'}</h2><button className="icon-button" onClick={() => setOpen(false)} aria-label="Close"><X size={18} /></button></div><form className="form-grid" onSubmit={submit}>
      {editing ? <label>Customer<input value={typeof editing.customer === 'string' ? editing.customer : editing.customer.fullName} readOnly /></label> : <label>Customer<select value={customer} onChange={(event) => setCustomer(event.target.value)} required><option value="">Select customer</option>{customers.map((item) => <option key={item._id} value={item._id}>{item.fullName}</option>)}</select></label>}
      <label>Expiry date<input type="date" value={expiryDate} onChange={(event) => setExpiryDate(event.target.value)} required /></label>
      <label className="full-width">Service description<textarea rows={3} value={serviceDescription} onChange={(event) => setServiceDescription(event.target.value)} required /></label>
      {lineItems.map((line, index) => <div className="full-width quotation-line" key={index}><input aria-label="Line description" placeholder="Description" value={line.description} onChange={(event) => setLineItems(lineItems.map((item, itemIndex) => itemIndex === index ? { ...item, description: event.target.value } : item))} required /><input aria-label="Quantity" type="number" min="0.01" step="0.01" value={line.quantity} onChange={(event) => setLineItems(lineItems.map((item, itemIndex) => itemIndex === index ? { ...item, quantity: Number(event.target.value) } : item))} /><input aria-label="Unit price" type="number" min="0" value={line.unitPrice} onChange={(event) => setLineItems(lineItems.map((item, itemIndex) => itemIndex === index ? { ...item, unitPrice: Number(event.target.value) } : item))} /><input aria-label="Discount percent" type="number" min="0" max="100" value={line.discount} onChange={(event) => setLineItems(lineItems.map((item, itemIndex) => itemIndex === index ? { ...item, discount: Number(event.target.value) } : item))} /></div>)}
      <button type="button" className="button secondary" onClick={() => setLineItems([...lineItems, { description: '', quantity: 1, unitPrice: 0, discount: 0 }])}>Add line</button>
      <label><span>Apply tax</span><select value={taxEnabled ? 'true' : 'false'} onChange={(event) => setTaxEnabled(event.target.value === 'true')}><option value="false">No tax</option><option value="true">Apply tax</option></select></label>
      {taxEnabled && <label>Tax rate (%)<input type="number" min="0" max="100" value={taxRate} onChange={(event) => setTaxRate(Number(event.target.value))} /></label>}
      <div className="modal-actions full-width"><button type="button" className="button secondary" onClick={() => setOpen(false)}>Cancel</button><button type="submit" className="button primary">{editing ? 'Save changes' : 'Create quotation'}</button></div>
    </form></section></div>}
  </>;
}
