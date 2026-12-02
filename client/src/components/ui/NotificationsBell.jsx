import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { useGetNotificationsQuery, useMarkNotificationsReadMutation } from '@/features/customers/customersApi';
import { timeAgo, cn } from '@/utils/format';

/** In-app notifications (order updates for customers, new work for staff). Polls every 60s. */
export function NotificationsBell({ tone = 'light' }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const { data } = useGetNotificationsQuery(undefined, { pollingInterval: 60000, skipPollingIfUnfocused: true });
  const [markRead] = useMarkNotificationsReadMutation();
  const unread = data?.unread || 0;
  const items = data?.items || [];

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
        className={cn('relative flex h-9 w-9 items-center justify-center rounded-full transition-colors', tone === 'light' ? 'text-ink-soft hover:bg-overlay hover:text-gold-600' : 'text-ink-soft hover:bg-overlay hover:text-gold-600')}
      >
        <Bell className="h-[18px] w-[18px]" />
        {unread > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-gold px-1 text-[10px] font-semibold text-on-gold">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div role="dialog" aria-label="Notifications" className="absolute right-0 top-full z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface shadow-[var(--shadow-pop)] overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="text-sm font-semibold text-ink">Notifications</p>
            {unread > 0 && <button type="button" className="text-xs text-gold-600 hover:underline" onClick={() => markRead()}>Mark all read</button>}
          </div>
          <ul className="max-h-96 divide-y divide-line overflow-y-auto">
            {items.length === 0 && <li className="px-4 py-8 text-center text-sm text-ink-muted">You're all caught up.</li>}
            {items.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  className={cn('block w-full px-4 py-3 text-left hover:bg-overlay', !n.readAt && 'bg-gold-50')}
                  onClick={() => {
                    if (!n.readAt) markRead([n.id]);
                    setOpen(false);
                    if (n.link) navigate(n.link);
                  }}
                >
                  <span className="flex items-start gap-2">
                    {!n.readAt && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-gold" aria-label="Unread" />}
                    <span className="min-w-0">
                      <span className="block text-sm text-ink">{n.title}</span>
                      {n.body && <span className="block truncate text-xs text-ink-muted">{n.body}</span>}
                      <span className="block text-xs text-ink-muted">{timeAgo(n.createdAt)}</span>
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
