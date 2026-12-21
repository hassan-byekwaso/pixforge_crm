import { useEffect, useState, type FormEvent } from 'react';
import { Inbox as InboxIcon, Plus, Search, Send, X } from 'lucide-react';
import { api, getErrorMessage, type ApiResult } from '../services/api';

interface Conversation { _id:string; channel:string; subject:string; status:'Open'|'Pending'|'Resolved'; unread:number; customer?:{fullName:string;email?:string;phone?:string}; assignedPerson?:{name:string}; lastMessageAt?:string }
interface Message { _id:string; direction:'inbound'|'outbound'; channel:string; sender:string; text:string; status:'Received'|'Draft'|'Approved'|'Queued'|'Sent'|'Delivered'|'Failed'; createdAt:string }

export function Inbox() {
 const [items,setItems]=useState<Conversation[]>([]);
 const [selected,setSelected]=useState<Conversation|null>(null);
 const [messages,setMessages]=useState<Message[]>([]);
 const [search,setSearch]=useState(''); const [statusFilter,setStatusFilter]=useState('');
 const [reply,setReply]=useState(''); const [error,setError]=useState(''); const [success,setSuccess]=useState('');
 const [createOpen,setCreateOpen]=useState(false); const [subject,setSubject]=useState(''); const [channel,setChannel]=useState('Manual');

 const load=async()=>{try{const r=await api.get<ApiResult<Conversation[]>>('/inbox/conversations',{params:{search,status:statusFilter,limit:100}});setItems(r.data.data)}catch(e){setError(getErrorMessage(e))}};
 useEffect(()=>{
  api.get<ApiResult<Conversation[]>>('/inbox/conversations',{params:{limit:100}}).then(response=>setItems(response.data.data)).catch(requestError=>setError(getErrorMessage(requestError)));
 },[]);

 const openConversation=async(item:Conversation)=>{setError('');try{const r=await api.get<ApiResult<{conversation:Conversation;messages:Message[]}>>(`/inbox/conversations/${item._id}`);setSelected(r.data.data.conversation);setMessages(r.data.data.messages);if(item.unread>0){await api.post(`/inbox/conversations/${item._id}/read`);setItems(current=>current.map(value=>value._id===item._id?{...value,unread:0}:value))}}catch(e){setError(getErrorMessage(e))}};

 const createConversation=async(event:FormEvent)=>{event.preventDefault();setError('');try{const r=await api.post<ApiResult<Conversation>>('/inbox/conversations',{channel,subject});setItems(current=>[r.data.data,...current]);setCreateOpen(false);setSubject('');setSuccess('Conversation created.')}catch(e){setError(getErrorMessage(e))}};

 const updateStatus=async(nextStatus:'Open'|'Pending'|'Resolved')=>{if(!selected)return;try{const r=await api.put<ApiResult<Conversation>>(`/inbox/conversations/${selected._id}`,{status:nextStatus});setSelected(r.data.data);setItems(current=>current.map(item=>item._id===selected._id?r.data.data:item));setSuccess('Conversation status updated.')}catch(e){setError(getErrorMessage(e))}};

 const saveDraft=async(event:FormEvent)=>{event.preventDefault();if(!selected)return;setError('');try{const r=await api.post<ApiResult<Message>>(`/inbox/conversations/${selected._id}/messages`,{text:reply});setMessages(current=>[...current,r.data.data]);setReply('');setSuccess('Reply saved as Draft. No provider message was sent.')}catch(e){setError(getErrorMessage(e))}};

 return <>
  <div className="page-heading"><div><h1>Customer inbox</h1><p>Unified conversation workspace</p></div><button className="button primary" onClick={()=>setCreateOpen(true)}><Plus size={17}/>New conversation</button></div>
  {error&&<div className="alert error">{error}</div>}{success&&<div className="alert success">{success}</div>}
  <section className="inbox-shell">
   <aside className="inbox-list panel"><div className="toolbar"><label className="search-field"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')void load()}} placeholder="Search conversations"/></label><select value={statusFilter} onChange={e=>{setStatusFilter(e.target.value);void load()}}><option value="">All</option><option>Open</option><option>Pending</option><option>Resolved</option></select></div>{items.length===0?<div className="empty-state">No conversations match this view.</div>:items.map(item=><button key={item._id} className={`conversation-row ${selected?._id===item._id?'active':''}`} onClick={()=>void openConversation(item)}><span><strong>{item.subject}</strong><small>{item.channel}{item.customer?` · ${item.customer.fullName}`:''}</small></span>{item.unread>0&&<b>{item.unread}</b>}</button>)}</aside>
   <section className="inbox-detail panel">{!selected?<div className="empty-state"><InboxIcon size={22}/>Select a conversation to view messages.</div>:<><header className="inbox-detail-header"><div><h2>{selected.subject}</h2><p>{selected.channel}{selected.customer?.email?` · ${selected.customer.email}`:''}</p></div><select value={selected.status} onChange={e=>void updateStatus(e.target.value as 'Open'|'Pending'|'Resolved')}><option>Open</option><option>Pending</option><option>Resolved</option></select></header><div className="inbox-contact"><span><b>Customer</b>{selected.customer?.fullName||'Not linked'}</span><span><b>Phone</b>{selected.customer?.phone||'Not provided'}</span><span><b>Assigned</b>{selected.assignedPerson?.name||'Unassigned'}</span></div><div className="message-timeline">{messages.length===0?<div className="empty-state">No messages yet.</div>:messages.map(message=><article key={message._id} className={`message ${message.direction}`}><header><strong>{message.direction==='outbound'?`You · ${message.status}`:message.channel}</strong><time>{new Date(message.createdAt).toLocaleString('en-KE',{timeZone:'Africa/Nairobi'})}</time></header><p>{message.text}</p></article>)}</div><form className="reply-composer" onSubmit={saveDraft}><textarea rows={4} value={reply} onChange={e=>setReply(e.target.value)} placeholder="Compose a reply draft. Nothing will be sent automatically." required/><button className="button primary" type="submit"><Send size={16}/>Save draft</button></form></>}</section>
  </section>
  {createOpen&&<div className="modal-backdrop"><section className="modal"><div className="modal-header"><h2>New conversation</h2><button className="icon-button" onClick={()=>setCreateOpen(false)} aria-label="Close"><X size={18}/></button></div><form className="form-grid" onSubmit={createConversation}><label>Channel<select value={channel} onChange={e=>setChannel(e.target.value)}><option>Manual</option><option>Website</option><option>Gmail</option><option>WhatsApp</option><option>Facebook</option><option>Instagram</option></select></label><label>Subject<input value={subject} onChange={e=>setSubject(e.target.value)} required/></label><div className="modal-actions full-width"><button type="button" className="button secondary" onClick={()=>setCreateOpen(false)}>Cancel</button><button type="submit" className="button primary">Create conversation</button></div></form></section></div>}
 </>;
}
