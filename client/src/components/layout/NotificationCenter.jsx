import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { getNotifications, getUnreadNotificationCount, markAllNotificationsRead, markNotificationRead } from '../../services/notificationService.js';
import { Button } from '../ui/Button.jsx';
import { Icon } from '../ui/Icon.jsx';

function relativeTime(value) {
  const date = new Date(value);
  const minutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(date);
}

export function NotificationCenter() {
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const rootRef = useRef(null);

  const refreshCount = useCallback(async () => {
    if (!currentUser) return;
    try { setUnreadCount((await getUnreadNotificationCount()).unreadCount || 0); } catch { /* Keep the last known badge count during transient failures. */ }
  }, [currentUser]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getNotifications({ page: 1, limit: 20 });
      setItems(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch (requestError) {
      setError(requestError.apiError?.message || requestError.message || 'Unable to load notifications.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    setItems([]);
    setUnreadCount(0);
    if (!currentUser) return undefined;
    refreshCount();
    const timer = window.setInterval(refreshCount, 60000);
    return () => window.clearInterval(timer);
  }, [currentUser?.id, refreshCount]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => { if (!rootRef.current?.contains(event.target)) setOpen(false); };
    const onKeyDown = (event) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const markAll = async () => {
    setBusy(true);
    setError('');
    try {
      await markAllNotificationsRead();
      setItems((current) => current.map((item) => ({ ...item, readAt: item.readAt || new Date().toISOString() })));
      setUnreadCount(0);
    } catch (requestError) {
      setError(requestError.apiError?.message || requestError.message || 'Unable to update notifications.');
    } finally { setBusy(false); }
  };

  const openNotification = async (item) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (!item.readAt) {
        const data = await markNotificationRead(item.id);
        setItems((current) => current.map((entry) => entry.id === item.id ? data.notification : entry));
        setUnreadCount((count) => Math.max(0, count - 1));
      }
      setOpen(false);
      if (item.relatedExpenseId) {
        const target = currentUser?.role === 'MANAGER'
          ? `/manager/review-queue/${item.relatedExpenseId}`
          : `/employee/expenses/${item.relatedExpenseId}`;
        navigate(target);
      }
    } catch (requestError) {
      setError(requestError.apiError?.message || requestError.message || 'Unable to update notification.');
    } finally { setBusy(false); }
  };

  if (!currentUser) return null;

  return (
    <div className="relative" ref={rootRef}>
      <button type="button" aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : 'Notifications'} aria-expanded={open} aria-controls="notification-panel" onClick={() => setOpen((value) => !value)} className="relative grid size-10 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600">
        <Icon name="bell" size={19}/>
        {unreadCount > 0 && <span aria-hidden="true" className="absolute -right-1 -top-1 min-w-4 rounded-full bg-danger px-1 text-center text-[9px] font-bold leading-4 text-white ring-2 ring-white">{unreadCount > 99 ? '99+' : unreadCount}</span>}
      </button>
      {open && <section id="notification-panel" aria-label="Notifications" className="absolute right-0 top-12 z-50 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-line px-4 py-3.5">
          <div><h2 className="text-sm font-semibold text-ink">Notifications</h2><p className="mt-0.5 text-[11px] text-muted">{unreadCount ? `${unreadCount} unread` : 'You’re all caught up'}</p></div>
          <Button variant="subtle" size="sm" disabled={!unreadCount || busy} onClick={markAll}>Mark all read</Button>
        </div>
        {error && <div role="alert" className="px-4 py-3 text-xs text-danger">{error} <button type="button" onClick={load} className="ml-1 font-semibold underline">Try again</button></div>}
        <div className="max-h-[min(65vh,28rem)] overflow-y-auto" aria-live="polite">
          {loading ? <div className="space-y-3 p-4" role="status" aria-label="Loading notifications">{[0, 1, 2].map((key) => <div key={key} className="h-16 animate-pulse rounded-xl bg-slate-100" />)}</div>
            : items.length ? <ul className="divide-y divide-line">{items.map((item) => <li key={item.id}>
              <button type="button" onClick={() => openNotification(item)} disabled={busy} className={`flex w-full gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-50 disabled:opacity-60 ${item.readAt ? '' : 'bg-blue-50/50'}`}>
                <span className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg ${item.readAt ? 'bg-slate-100 text-slate-500' : 'bg-blue-100 text-brand-800'}`}><Icon name="bell" size={16}/></span>
                <span className="min-w-0 flex-1"><span className="flex items-start justify-between gap-2"><span className="text-xs font-semibold text-ink">{item.title}</span><time className="shrink-0 text-[10px] text-muted">{relativeTime(item.createdAt)}</time></span><span className="mt-1 block text-xs leading-5 text-slate-600">{item.message}</span></span>
                {!item.readAt && <span aria-label="Unread" className="mt-1.5 size-2 shrink-0 rounded-full bg-brand-600"/>}
              </button>
            </li>)}</ul>
            : !error && <div className="px-6 py-10 text-center"><span className="mx-auto grid size-10 place-items-center rounded-xl bg-slate-100 text-slate-500"><Icon name="bell" size={19}/></span><p className="mt-3 text-sm font-semibold text-ink">No notifications yet</p><p className="mt-1 text-xs text-muted">Expense updates will appear here.</p></div>}
        </div>
        {!loading && items.length > 0 && <div className="border-t border-line px-4 py-2.5 text-center text-[10px] text-muted">Showing your latest {items.length} notifications</div>}
      </section>}
    </div>
  );
}
