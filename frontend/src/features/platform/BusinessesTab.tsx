import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchBusinesses, fetchLabelsAdmin, fetchPlatformStats, type BusinessRow, type BusinessStatus } from '../../api/platform.api';
import { fetchLimitsOverview } from '../../api/licensing.api';
import { Pagination } from '../../components/Pagination';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock } from '../../components/ui/Loading';
import { SearchInput } from '../../components/ui/SearchInput';
import { useDebounced } from '../../hooks/useDebounced';
import { useUrlField } from '../../hooks/useUrlState';
import { agoFrom, daysLeftText } from '../../lib/ago';
import { SHOP_FEATURES } from '../../lib/shop';
import type { ShopFeatureKey } from '../../types';
import { PagePlaceholderError } from '../directory/parts';

const STATUS: Record<BusinessStatus, { label: string; cls: string }> = {
  pending: { label: 'Onay bekliyor', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200' },
  active: { label: 'Etkin', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200' },
  suspended: { label: 'Askıda', cls: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200' },
};

type Filter = BusinessStatus | 'expiring' | 'online' | 'removed' | '';

const GRID = 'grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-3 lg:grid-cols-[minmax(0,2.4fr)_minmax(0,1.3fr)_1fr_1fr] sm:[&>:first-child]:col-span-3 lg:[&>:first-child]:col-span-1';

export function OnlineDot({ on }: { on: boolean }) {
  return <span role="img" aria-label={on ? 'çevrimiçi' : 'çevrimdışı'} title={on ? 'Son 20 dakikada kullandı' : 'Çevrimdışı'} className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${on ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'}`} />;
}

export function StatusBadge({ b }: { b: BusinessRow }) {
  if (b.removedAt) return <span className="badge bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200">Silindi</span>;
  if (b.status !== 'active') return <span className={`badge ${STATUS[b.status].cls}`}>{STATUS[b.status].label}</span>;
  return b.isActive ? null : <span className="badge bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200">Pasif</span>;
}

/** İşletme listesi: sahibi, paketi, kalan süresi, çevrimiçi mi, son giriş ve son işlem. Dokununca işletme sayfası açılır. */
export function BusinessesTab({ onOpen }: { onOpen: (id: string) => void }) {
  const [filter, setFilter] = useUrlField<Filter>('durum', '');
  const [search, setSearch] = useState('');
  const [labelId, setLabelId] = useState('');
  const [feature, setFeature] = useState<ShopFeatureKey | ''>('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const q = useDebounced(search.trim(), 350);
  const labels = useQuery({ queryKey: ['platform', 'labels'], queryFn: fetchLabelsAdmin, staleTime: 60_000 });

  // Limit ve kullanım özeti (ana işletme başına); şubeler ana işletmeyle birlikte sayılır.
  const limitRows = useQuery({ queryKey: ['platform', 'limits'], queryFn: fetchLimitsOverview, refetchInterval: 60_000 });
  const limitsById = new Map((limitRows.data ?? []).map((r) => [r.shopId, r]));
  const overCount = (limitRows.data ?? []).filter((r) => r.over.length > 0).length;

  const stats = useQuery({ queryKey: ['platform', 'stats'], queryFn: fetchPlatformStats, refetchInterval: 60_000 });
  const list = useQuery({
    queryKey: ['platform', 'businesses', filter, q, labelId, feature, page, pageSize],
    queryFn: () =>
      fetchBusinesses({
        status: filter === 'pending' || filter === 'active' || filter === 'suspended' ? filter : undefined,
        online: filter === 'online' ? true : undefined,
        removed: filter === 'removed' ? true : undefined,
        expiring: filter === 'expiring' ? true : undefined,
        search: q || undefined,
        labelId: labelId || undefined,
        feature: feature || undefined,
        page,
        limit: pageSize,
      }),
    placeholderData: keepPreviousData,
  });

  const st = stats.data;
  const filters: { id: Filter; label: string; value?: number }[] = [
    { id: '', label: 'Tümü', value: st?.total },
    { id: 'online', label: 'Çevrimiçi', value: st?.online },
    { id: 'pending', label: 'Onay bekleyen', value: st?.pending },
    { id: 'expiring', label: 'Süresi biten', value: st && st.expiringSoon + st.expired },
    { id: 'suspended', label: 'Askıda', value: st?.suspended },
    { id: 'removed', label: 'Silinen', value: st?.removed },
  ];

  return (
    <div className="space-y-4">
      {overCount > 0 && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-900/30 dark:text-amber-100" role="status">
          ⚠ {overCount} işletmenin kullanımı limitini aşıyor (kırmızı rozet). Var olan kayıtlar silinmez; yalnız yeni ekleme engellenir.
        </p>
      )}
      <div className="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Duruma göre süz">
        {filters.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => {
              setFilter(f.id);
              setPage(1);
            }}
            className={`min-h-[40px] shrink-0 rounded-lg border px-3 text-sm md:min-h-[34px] ${filter === f.id ? 'border-blue-600 bg-blue-50 font-medium text-blue-800 dark:bg-blue-950/40 dark:text-blue-200' : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800'}`}
          >
            {f.label} <span className="tabular-nums text-slate-500 dark:text-slate-400">{f.value ?? ''}</span>
          </button>
        ))}
      </div>
      <div className="card space-y-3">
        <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="İşletme, sahip, telefon, il ara…" />
        {/* İş kolu etiketine (malzemeci, baskıcı, atölye, montaj ...) ve açılan özelliğe göre süz. */}
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="İş koluna göre süz">
          <span className="text-xs font-medium text-slate-500">İş kolu:</span>
          <button
            type="button"
            className={`badge min-h-[32px] px-3 ${labelId === '' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200'}`}
            onClick={() => { setLabelId(''); setPage(1); }}
          >
            Tümü
          </button>
          {(labels.data ?? []).filter((l) => l.isActive !== false).map((l) => (
            <button
              key={l.id}
              type="button"
              aria-pressed={labelId === l.id}
              className={`badge min-h-[32px] px-3 ${labelId === l.id ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200'}`}
              onClick={() => { setLabelId(labelId === l.id ? '' : l.id); setPage(1); }}
            >
              {l.name}
              {typeof l.shopCount === 'number' && <span className="ml-1 opacity-70">{l.shopCount}</span>}
            </button>
          ))}
        </div>
        <label className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          Özellik:
          <select
            className="input w-auto min-w-[14rem]"
            value={feature}
            onChange={(e) => { setFeature(e.target.value as ShopFeatureKey | ''); setPage(1); }}
            aria-label="Açık özelliğe göre süz"
          >
            <option value="">Hepsi</option>
            {SHOP_FEATURES.map((f) => (
              <option key={f.key} value={f.key}>{f.label} açık olanlar</option>
            ))}
          </select>
        </label>
      </div>

      {list.isError && <PagePlaceholderError />}
      {list.isLoading && <LoadingBlock rows={5} />}
      {list.data?.items.length === 0 && <EmptyState icon="🏭" title="Bu süzgeçle işletme yok" />}
      {!!list.data?.items.length && (
        <ul className="card divide-y divide-slate-100 overflow-hidden p-0 dark:divide-slate-700">
          <li aria-hidden className={`${GRID} hidden px-4 py-2 text-xs font-medium text-slate-500 dark:text-slate-400 lg:grid`}>
            <span>İşletme ve sahibi</span>
            <span>Paket</span>
            <span>Son giriş</span>
            <span>{filter === 'removed' ? 'Kalıcı silinme' : 'Son işlem'}</span>
          </li>
          {list.data.items.map((b) => (
            <li key={b.id}>
              <button type="button" onClick={() => onOpen(b.id)} className={`${GRID} w-full px-4 py-3 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-700/40`}>
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2 font-medium">
                    <OnlineDot on={b.online} />
                    {b.name}
                    <StatusBadge b={b} />
                    {!!limitsById.get(b.id)?.over.length && <span className="badge bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200">limit aşıldı</span>}
                  </span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400">
                    {[b.parentShopId ? 'şube' : null, b.owner?.name ?? 'sahibi yazılmamış', b.owner?.phone ?? b.phone, [b.district, b.province].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="text-slate-600 dark:text-slate-300">
                  {limitsById.get(b.id)?.planName ?? b.plan}, <span className={b.daysLeft !== null && b.daysLeft < 0 ? 'text-red-600 dark:text-red-400' : b.daysLeft !== null && b.daysLeft <= 7 ? 'text-orange-700 dark:text-orange-300' : ''}>{daysLeftText(b.daysLeft)}</span>
                </span>
                <span className="text-slate-600 dark:text-slate-300">
                  <span className="lg:hidden">Son giriş: </span>
                  {b.online ? 'çevrimiçi' : agoFrom(b.lastLoginAt)}
                </span>
                <span className="text-slate-600 dark:text-slate-300">
                  <span className="lg:hidden">{b.removedAt ? 'Kalıcı silinme: ' : 'Son işlem: '}</span>
                  {b.purgeAt ? new Date(b.purgeAt).toLocaleDateString('tr-TR') : agoFrom(b.lastActivityAt)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {list.data && list.data.meta.total > 0 && (
        <Pagination
          page={list.data.meta.page}
          pageCount={list.data.meta.pageCount}
          total={list.data.meta.total}
          pageSize={pageSize}
          onPage={setPage}
          onPageSize={(n) => {
            setPageSize(n);
            setPage(1);
          }}
        />
      )}
    </div>
  );
}

