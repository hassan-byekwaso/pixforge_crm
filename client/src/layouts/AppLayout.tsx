import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { LayoutDashboard, Users, UserRoundSearch, CalendarClock, BriefcaseBusiness, ListChecks, ReceiptText, MessageSquareText, ChartNoAxesColumn, Bell, Settings as SettingsIcon, Menu, X, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function AppLayout() {
  const [open, setOpen] = useState(false);
  const { user, logout } = useAuth();

  return (
    <div className="app-shell">
      <aside className={open ? 'sidebar open' : 'sidebar'}>
        <div className="brand"><span className="brand-mark">P</span><div><strong>PixForge</strong><small>AI CRM</small></div></div>
        <button className="sidebar-close icon-button" onClick={() => setOpen(false)} aria-label="Close navigation"><X size={18} /></button>
        <nav>
          <NavLink to="/" end onClick={() => setOpen(false)}><LayoutDashboard size={18} /><span>Overview</span></NavLink>
          <NavLink to="/customers" onClick={() => setOpen(false)}><Users size={18} /><span>Customers</span></NavLink>
          <NavLink to="/leads" onClick={() => setOpen(false)}><UserRoundSearch size={18} /><span>Leads</span></NavLink>
          <NavLink to="/follow-ups" onClick={() => setOpen(false)}><CalendarClock size={18} /><span>Follow-ups</span></NavLink>
          <NavLink to="/projects" onClick={() => setOpen(false)}><BriefcaseBusiness size={18} /><span>Projects</span></NavLink>
          <NavLink to="/tasks" onClick={() => setOpen(false)}><ListChecks size={18} /><span>Tasks</span></NavLink>
          <NavLink to="/quotations" onClick={() => setOpen(false)}><ReceiptText size={18} /><span>Quotations</span></NavLink>
          <NavLink to="/inbox" onClick={() => setOpen(false)}><MessageSquareText size={18} /><span>Inbox</span></NavLink>
          <NavLink to="/reports" onClick={() => setOpen(false)}><ChartNoAxesColumn size={18} /><span>Reports</span></NavLink>
          <NavLink to="/notifications" onClick={() => setOpen(false)}><Bell size={18} /><span>Notifications</span></NavLink>
          <NavLink to="/settings" onClick={() => setOpen(false)}><SettingsIcon size={18} /><span>Settings</span></NavLink>
        </nav>
      </aside>
      {open && <button className="sidebar-backdrop" onClick={() => setOpen(false)} aria-label="Close navigation" />}
      <div className="app-main">
        <header className="topbar">
          <button className="icon-button menu-button" onClick={() => setOpen(true)} aria-label="Open navigation"><Menu size={20} /></button>
          <div className="topbar-title">PixForge AI CRM</div>
          <div className="profile">
            <div className="profile-copy"><strong>{user?.name}</strong><span>Administrator</span></div>
            <button className="icon-button" onClick={() => void logout()} aria-label="Sign out"><LogOut size={18} /></button>
          </div>
        </header>
        <main className="content"><Outlet /></main>
      </div>
    </div>
  );
}
