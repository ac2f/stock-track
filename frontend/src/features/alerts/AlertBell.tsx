import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { alertsApi, type AlertItem } from '../../api/alerts.api';
import { useAuth } from '../../context/AuthContext';
import { formatDateTime } from '../../lib/format';
import { EmptyState } from '../../components/ui/EmptyState';
import { PushToggle } from './PushToggle';

const ICON: Record<string, string> = {
  quote_viewed: '👁',
  quote_accepted: '✅',
  quote_revision: '✏️',
  quote_rejected: '✖️',
  quote_note: '💬',
  quote_unanswered: '⏰',
  customer_request: '🙋',
};

export function useAlerts() {
  const { shop, can } = useAuth();
  return useQuery({
    queryKey: ['alerts', shop?.id],
    queryFn: alertsApi.inbox,
    enabled: !!shop && can('quotes'),
    refetchInterval: 60_000,
    staleTime: 30_000,
    meta: { ambient: true },
  });
}

/** 🔔 Müşterinin teklifte ve taleplerde yaptıkları: okunmamış sayısı ve son 30 bildirim. */
export function AlertBell({ className = '', label }: { className?: string; label?: string }) {
  const { shop, can } = useAuth();
  const { data } = useAlerts();
  const [open, setOpen] = useState(false);
  if (!shop || !can('quotes')) return null;
  const unread = data?.unread ?? 0;
  return (
    <>
      <button type="button" className={`relative ${className}`} onClick={() => setOpen(true)} aria-label={unread ? `Bildirimler, ${unread} okunmamış` : 'Bildirimler'} title="Bildirimler">
        <span aria-hidden>🔔</span>
        {label && <span className="flex-1 text-left">{label}</span>}
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 min-w-[18px] rounded-full bg-red-600 px-1 text-center text-[11px] font-semibold leading-[18px] text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && <AlertPanel items={data?.items} onClose={() => setOpen(false)} />}
    </>
  );
}

function AlertPanel({ items, onClose }: { items: AlertItem[] | undefined; onClose: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { can } = useAuth();
  const box = useRef<HTMLDivElement>(null);
  // Açıldığı andaki okunmamışlar kutu açıkken vurgulu kalsın.
  const [shown] = useState(items);
  const read = useMutation({ mutationFn: alertsApi.read, onSuccess: () => qc.invalidateQueries({ queryKey: ['alerts'] }) });
  const list = shown ?? items;
  useEffect(() => {
    read.mutate();
    box.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="animate-fade fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/60 sm:items-start sm:justify-end sm:p-4" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Bildirimler"
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
        className="flex max-h-[85dvh] w-full max-w-md flex-col rounded-t-2xl bg-white shadow-2xl focus:outline-none sm:rounded-2xl dark:bg-slate-800"
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-700">
          <h2 className="font-semibold">🔔 Bildirimler</h2>
          <span className="flex items-center gap-1">
            {can('settings') && (
              <Link className="btn-ghost btn-sm" to="/settings#ayar-olay-bildirimleri" onClick={onClose}>
                Ayarla
              </Link>
            )}
            <button className="btn-ghost btn-sm" onClick={onClose} aria-label="Kapat">
              ✕
            </button>
          </span>
        </div>
        <div className="border-b border-slate-200 px-4 py-2 dark:border-slate-700">
          <PushToggle compact />
        </div>
        <ul className="flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-700">
          {!list && [0, 1, 2].map((i) => <li key={i} className="px-4 py-3"><div className="skeleton h-10" /></li>)}
          {list?.length === 0 && (
            <li>
              <EmptyState compact icon="🔕" title="Henüz bildirim yok" hint="Müşteri teklifi açınca, yanıtlayınca ya da not yazınca burada görünür." />
            </li>
          )}
          {list?.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                className={`flex w-full gap-3 px-4 py-3 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-700/50 ${n.unread ? 'bg-blue-50/70 dark:bg-blue-950/30' : ''}`}
                onClick={() => {
                  onClose();
                  if (n.link?.startsWith('/')) navigate(n.link);
                }}
              >
                <span aria-hidden>{ICON[n.event] ?? '🔔'}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{n.subject}</span>
                  <span className="block break-words text-slate-600 dark:text-slate-300">{n.body}</span>
                  <span className="block text-xs text-slate-500">{formatDateTime(n.createdAt)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
