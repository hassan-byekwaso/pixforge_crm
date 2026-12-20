import { useEffect, useState } from 'react';
import { Users, UserPlus, UserCheck } from 'lucide-react';
import { api, getErrorMessage, type ApiResult } from '../services/api';

interface DashboardData {
  totalCustomers: number; activeCustomers: number; newCustomersThisMonth: number;
  recentCustomers: Array<{ _id: string; fullName: string; customerType: string; createdAt: string }>;
}

export function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState('');

  useEffect(() => { api.get<ApiResult<DashboardData>>('/dashboard').then((response) => setData(response.data.data)).catch((requestError) => setError(getErrorMessage(requestError))); }, []);

  if (error) return <div className="alert error">{error}</div>;
  if (!data) return <div className="loading-state">Loading dashboard...</div>;

  const cards = [
    ['Total customers', data.totalCustomers, Users],
    ['Active customers', data.activeCustomers, UserCheck],
    ['New this month', data.newCustomersThisMonth, UserPlus],
  ] as const;

  return <>
    <div className="page-heading"><div><h1>Overview</h1><p>Today’s business overview</p></div></div>
    <section className="metric-grid">
      {cards.map(([label, value, Icon]) => <article className="metric-card" key={label}><div><span>{label}</span><strong>{value}</strong></div><div className="metric-icon"><Icon size={20} /></div></article>)}
    </section>
    <section className="panel">
      <div className="panel-header"><div><h2>Recent customers</h2><p>Newest records from your customer database</p></div></div>
      {data.recentCustomers.length === 0 ? <div className="empty-state">No customers yet. Add the first customer to begin.</div> :
        <div className="table-wrap"><table><thead><tr><th>Customer</th><th>Type</th><th>Created</th></tr></thead><tbody>
          {data.recentCustomers.map((customer) => <tr key={customer._id}><td>{customer.fullName}</td><td>{customer.customerType}</td><td>{new Date(customer.createdAt).toLocaleDateString()}</td></tr>)}
        </tbody></table></div>}
    </section>
  </>;
}
