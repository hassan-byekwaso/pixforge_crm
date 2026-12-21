import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './layouts/AppLayout';
import { useAuth } from './context/AuthContext';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { Customers } from './pages/Customers';
import { Settings } from './pages/Settings';
import { Leads } from './pages/Leads';
import { FollowUps } from './pages/FollowUps';
import { Projects } from './pages/Projects';
import { Tasks } from './pages/Tasks';
import { Quotations } from './pages/Quotations';
import { Inbox } from './pages/Inbox';
import { Reports } from './pages/Reports';
import { Notifications } from './pages/Notifications';

export function App() {
  const { user, loading } = useAuth();
  if (loading) return <div className="app-loading">Loading PixForge CRM...</div>;

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
      <Route element={user ? <AppLayout /> : <Navigate to="/login" replace />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/customers" element={<Customers />} />
        <Route path="/leads" element={<Leads />} />
        <Route path="/follow-ups" element={<FollowUps />} />
        <Route path="/projects" element={<Projects />} />
        <Route path="/tasks" element={<Tasks />} />
        <Route path="/quotations" element={<Quotations />} />
        <Route path="/inbox" element={<Inbox />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to={user ? '/' : '/login'} replace />} />
    </Routes>
  );
}
