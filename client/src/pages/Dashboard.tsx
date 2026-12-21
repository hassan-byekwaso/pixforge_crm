import { useEffect, useState } from 'react';
import { Users, UserPlus, UserCheck, Target, CalendarClock, BriefcaseBusiness } from 'lucide-react';
import { api, getErrorMessage, type ApiResult } from '../services/api';

interface DashboardData {
  totalCustomers: number; activeCustomers: number; newCustomersThisMonth: number;
  totalLeads: number; activeLeads: number; wonLeads: number; lostLeads: number;
  leadConversionRate: number; estimatedPipelineValue: number; overdueFollowUps: number;
  dueTodayFollowUps: number; upcomingFollowUps: number; completedFollowUps: number;
  monthlyLeads: number; monthlyCustomers: number; activeProjects: number; completedProjects: number;
  pendingTasks: number; wonQuotationValue: number;
  leadsBySource: Array<{ _id: string; count: number }>; leadsByStage: Array<{ _id: string; count: number }>;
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
    ['New customers this month', data.monthlyCustomers, UserPlus],
    ['Total leads', data.totalLeads, Target],
    ['Won leads', data.wonLeads, BriefcaseBusiness],
    ['Conversion rate', `${data.leadConversionRate}%`, UserCheck],
    ['Overdue follow-ups', data.overdueFollowUps, CalendarClock],
    ['Active projects', data.activeProjects, BriefcaseBusiness],
    ['Pending tasks', data.pendingTasks, UserCheck],
  ] as const;

  return <>
    <div className="page-heading"><div><h1>Overview</h1><p>Today’s business overview</p></div></div>
    <section className="metric-grid">
      {cards.map(([label, value, Icon]) => <article className="metric-card" key={label}><div><span>{label}</span><strong>{value}</strong></div><div className="metric-icon"><Icon size={20} /></div></article>)}
    </section>
    <section className="metric-grid"><article className="metric-card"><div><span>Estimated pipeline</span><strong>{new Intl.NumberFormat('en-KE', { style: 'currency', currency: 'KES', maximumFractionDigits: 0 }).format(data.estimatedPipelineValue)}</strong></div></article><article className="metric-card"><div><span>Follow-ups today</span><strong>{data.dueTodayFollowUps}</strong></div></article><article className="metric-card"><div><span>Upcoming follow-ups</span><strong>{data.upcomingFollowUps}</strong></div></article><article className="metric-card"><div><span>Accepted quotation value</span><strong>{new Intl.NumberFormat('en-KE', { style: 'currency', currency: 'KES', maximumFractionDigits: 0 }).format(data.wonQuotationValue)}</strong></div></article></section>
    <section className="panel analytics-grid"><div><h2>Leads by stage</h2>{data.leadsByStage.map((item) => <div className="analytics-row" key={item._id}><span>{item._id}</span><strong>{item.count}</strong></div>)}</div><div><h2>Leads by source</h2>{data.leadsBySource.map((item) => <div className="analytics-row" key={item._id}><span>{item._id}</span><strong>{item.count}</strong></div>)}</div></section>
    <section className="panel">
      <div className="panel-header"><div><h2>Recent customers</h2><p>Newest records from your customer database</p></div></div>
      {data.recentCustomers.length === 0 ? <div className="empty-state">No customers yet. Add the first customer to begin.</div> :
        <div className="table-wrap"><table><thead><tr><th>Customer</th><th>Type</th><th>Created</th></tr></thead><tbody>
          {data.recentCustomers.map((customer) => <tr key={customer._id}><td>{customer.fullName}</td><td>{customer.customerType}</td><td>{new Date(customer.createdAt).toLocaleDateString()}</td></tr>)}
        </tbody></table></div>}
    </section>
  </>;
}
