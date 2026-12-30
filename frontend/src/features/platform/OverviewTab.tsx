import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchBusinesses, fetchPlatformStats, type BusinessRow } from '../../api/platform.api';
import { fetchLimitsOverview } from '../../api/licensing.api';
import { SkeletonLines } from '../../components/ui/Loading';
import { agoFrom, daysLeftText } from '../../lib/ago';
import { OnlineDot } from './BusinessesTab';

/** Panelin ilk ekranı: ilgilenilmesi gerekenler ve şu an programı kullananlar. */
export function OverviewTab({ pendingRequests, go }: { pendingRequests: number; go: (tab: string, extra?: Record<string, string>) => void }) {
  const stats = useQuery({ queryKey: ['platform', 'stats'], queryFn: fetchPlatformStats, refetchInterval: 60_000 });
  const limits = useQuery({ queryKey: ['platform', 'limits'], queryFn: fetchLimitsOverview });
  const online = useQuery({ queryKey: ['platform', 'businesses', 'online'], queryFn: () => fetchBusinesses({ online: true, limit: 10 }), refetchInterval: 60_000 });
  const ending = useQuery({ queryKey: ['platform', 'businesses', 'ending'], queryFn: () => fetchBusinesses({ expiring: true, limit: 10 }) });
  const s = stats.data;
  const over = (limits.data ?? []).filter((r) => r.over.length > 0).length;
  const todo: { text: string; n: number; onClick: () => void }[] = s
    ? [
        { text: 'onay bekleyen işletme', n: s.pending, onClick: () => go('approvals') },
        { text: 'onay bekleyen değişiklik', n: pendingRequests, onClick: () => go('approvals') },
        { text: 'bakılmamış sahip kaydı', n: s.ownersToReview, onClick: () => go('owners') },
        { text: 'limitini aşan işletme', n: over, onClick: () => go('businesses') },
        { text: 'silinmiş, geri alınabilir işletme', n: s.removed, onClick: () => go('businesses', { durum: 'removed' }) },
      ].filter((x) => x.n > 0)
    : [];
  return (
    <div className="space-y-4">
      <section className="card">
        <h2 className="mb-2 font-semibold">Sizi bekleyenler</h2>
        {!s ? (
          <SkeletonLines rows={3} />
        ) : todo.length ? (
          <ul className="divide-y divide-slate-100 dark:divide-slate-700">
            {todo.map((t) => (
              <li key={t.text}>
                <button type="button" onClick={t.onClick} className="flex min-h-[44px] w-full items-center gap-3 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-700/40">
                  <b className="w-8 text-right text-base tabular-nums">{t.n}</b>
                  <span className="flex-1">{t.text}</span>
                  <span aria-hidden className="text-slate-400">
                    ›
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500 dark:text-slate-400">Bekleyen bir şey yok.</p>
        )}
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <ShopList title={`Şu an çevrimiçi${s ? ` (${s.online})` : ''}`} rows={online.data?.items} empty="Son 20 dakikada programı kullanan işletme yok." right={(b) => agoFrom(b.lastActivityAt)} rightHint="son işlem" go={go} />
        <ShopList title="Süresi biten ya da bitmek üzere olan" rows={ending.data?.items} empty="Önümüzdeki 7 günde biten yok." right={(b) => daysLeftText(b.daysLeft)} go={go} />
      </div>
      {s && (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Toplam {s.total} işletme: {s.active} etkin, {s.suspended} askıda, {s.pending} onay bekliyor.
        </p>
      )}
    </div>
  );
}

function ShopList({ title, rows, empty, right, rightHint, go }: { title: string; rows?: BusinessRow[]; empty: string; right: (b: BusinessRow) => ReactNode; rightHint?: string; go: (tab: string, extra?: Record<string, string>) => void }) {
  return (
    <section className="card">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {rightHint && !!rows?.length && <span className="text-xs text-slate-500 dark:text-slate-400">{rightHint}</span>}
      </div>
      {!rows ? (
        <SkeletonLines rows={3} />
      ) : rows.length ? (
        <ul className="divide-y divide-slate-100 dark:divide-slate-700">
          {rows.map((b) => (
            <li key={b.id}>
              <button type="button" onClick={() => go('businesses', { b: b.id })} className="flex min-h-[44px] w-full items-center gap-2 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-700/40">
                <OnlineDot on={b.online} />
                <span className="min-w-0 flex-1 truncate">{b.name}</span>
                <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">{right(b)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500 dark:text-slate-400">{empty}</p>
      )}
    </section>
  );
}
