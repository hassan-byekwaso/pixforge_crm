import { useEffect, useState } from 'react';
import { Bell, Check } from 'lucide-react';
import { api, getErrorMessage, type ApiResult } from '../services/api';

interface NotificationItem {
  _id: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

type ReadFilter = 'all' | 'unread' | 'read';

export function Notifications() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [filter, setFilter] = useState<ReadFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      setSuccess('');
      try {
        const read = filter === 'all' ? undefined : String(filter === 'read');
        const response = await api.get<ApiResult<NotificationItem[]>>('/notifications', { params: { read } });
        if (active) setItems(response.data.data);
      } catch (requestError) {
        if (active) setError(getErrorMessage(requestError));
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [filter, refreshKey]);

  const markRead = async (item: NotificationItem) => {
    setError('');
    setSuccess('');
    try {
      await api.post(`/notifications/${item._id}/read`);
      if (filter === 'unread') setItems((current) => current.filter((value) => value._id !== item._id));
      else setItems((current) => current.map((value) => value._id === item._id ? { ...value, read: true } : value));
      setSuccess('Notification marked as read.');
    } catch (requestError) {
      setSuccess('');
      setError(getErrorMessage(requestError));
    }
  };

  const formatDate = (value: string) => new Intl.DateTimeFormat('en-KE', {
    timeZone: 'Africa/Nairobi', dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date(value));

  return <>
    <div className="page-heading"><div><h1>Notifications</h1><p>Updates for your business workspace</p></div></div>
    {error && <div className="alert error" role="alert">{error}<button className="button secondary" onClick={() => setRefreshKey((value) => value + 1)}>Retry</button></div>}
    {success && <div className="alert success" role="status">{success}</div>}
    <section className="panel">
      <div className="toolbar notification-toolbar">
        <div className="view-toggle" role="group" aria-label="Notification filter">
          {(['all', 'unread', 'read'] as const).map((value) => <button key={value} type="button" className={filter === value ? 'active' : ''} aria-pressed={filter === value} onClick={() => setFilter(value)}>{value[0].toUpperCase()+value.slice(1)}</button>)}
        </div>
      </div>
      {loading ? <div className="loading-state" role="status">Loading notifications...</div> : items.length === 0 ?
        <div className="empty-state"><Bell size={20} /><p>{filter === 'unread' ? 'No unread notifications.' : filter === 'read' ? 'No read notifications.' : 'No notifications yet.'}</p></div> :
        <div className="notification-list">{items.map((item) => <article className={`notification-row${item.read ? '' : ' unread'}`} key={item._id} aria-label={`${item.read ? 'Read' : 'Unread'} notification: ${item.title}`}>
          <span className={`notification-indicator${item.read ? ' read' : ''}`} aria-hidden="true" />
          <div className="notification-copy"><div className="notification-title"><strong>{item.title}</strong><span className="status">{item.read ? 'Read' : 'Unread'}</span></div><p>{item.message}</p><div className="notification-meta"><span>{item.type}</span><time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time></div></div>
          {!item.read && <button className="icon-button" onClick={() => void markRead(item)} aria-label={`Mark ${item.title} as read`} title="Mark as read"><Check size={17} /></button>}
        </article>)}</div>}
    </section>
  </>;
}