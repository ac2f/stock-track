import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  downloadMovementsCsv,
  fetchMovements,
  MOVEMENT_LABELS,
  type MovementFilters,
  type MovementType,
} from '../../api/stock.api';
import { fetchWarehouses } from '../../api/warehouses.api';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingBlock } from '../../components/ui/Loading';
import { Pagination } from '../../components/Pagination';
import { formatDateTime, formatNumber } from '../../lib/format';

/** Stok hareket defteri: filtreli liste + CSV. `plateId` verilirse yalnız o kalemin geçmişi. */
export function MovementsPanel({ plateId }: { plateId?: string }) {
  const [filters, setFilters] = useState<MovementFilters>({ page: 1, limit: 50, plateId });
  const set = (patch: Partial<MovementFilters>) => setFilters((f) => ({ ...f, ...patch, page: patch.page ?? 1 }));
  const { data, isLoading } = useQuery({ queryKey: ['stock-movements', filters], queryFn: () => fetchMovements(filters) });
  const { data: warehouses } = useQuery({ queryKey: ['warehouses'], queryFn: fetchWarehouses });

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <label className="text-xs">
          <span className="label">Tür</span>
          <select className="input" value={filters.type ?? ''} onChange={(e) => set({ type: e.target.value as MovementType | '' })}>
            <option value="">Tümü</option>
            {(Object.keys(MOVEMENT_LABELS) as MovementType[]).map((t) => (
              <option key={t} value={t}>{MOVEMENT_LABELS[t]}</option>
            ))}
          </select>
        </label>
        <label className="text-xs">
          <span className="label">Depo</span>
          <select className="input" value={filters.warehouseId ?? ''} onChange={(e) => set({ warehouseId: e.target.value || undefined })}>
            <option value="">Tümü</option>
            {warehouses?.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </label>
        <label className="text-xs">
          <span className="label">Başlangıç</span>
          <input className="input" type="date" value={filters.from ?? ''} onChange={(e) => set({ from: e.target.value || undefined })} />
        </label>
        <label className="text-xs">
          <span className="label">Bitiş</span>
          <input className="input" type="date" value={filters.to ?? ''} onChange={(e) => set({ to: e.target.value ? `${e.target.value}T23:59:59` : undefined })} />
        </label>
        <div className="flex items-end">
          <button className="btn-secondary w-full" onClick={() => void downloadMovementsCsv(filters)}>CSV indir</button>
        </div>
      </div>

      {isLoading ? (
        <LoadingBlock />
      ) : !data?.items.length ? (
        <EmptyState icon="📒" title="Hareket yok" hint="Stok girişi, satış, işleme ve sayım yapıldıkça burada görünür." />
      ) : (
        <>
          <ul className="space-y-1.5 sm:hidden">
            {data.items.map((m) => (
              <li key={m.id} className="card !p-2.5 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="font-medium">{m.plateName ?? '—'}</span>
                  <span className={m.quantity < 0 ? 'font-semibold text-red-600' : 'font-semibold text-emerald-700'}>
                    {m.quantity > 0 ? '+' : ''}{formatNumber(m.quantity)} {m.unit}
                  </span>
                </div>
                <div className="text-xs text-slate-500">
                  {m.typeLabel} · bakiye {formatNumber(m.balanceAfter)} · {formatDateTime(m.createdAt)}
                </div>
                {m.note && <div className="text-xs text-slate-500">{m.note}</div>}
              </li>
            ))}
          </ul>
          <div className="card hidden overflow-x-auto !p-0 sm:block">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2">Tarih</th>
                  <th className="px-3 py-2">Kalem</th>
                  <th className="px-3 py-2">Tür</th>
                  <th className="px-3 py-2 text-right">Miktar</th>
                  <th className="px-3 py-2 text-right">Bakiye</th>
                  <th className="px-3 py-2">Not</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((m) => (
                  <tr key={m.id} className="border-t border-slate-100">
                    <td className="whitespace-nowrap px-3 py-1.5">{formatDateTime(m.createdAt)}</td>
                    <td className="px-3 py-1.5">{m.plateName ?? '—'} <span className="text-xs text-slate-400">{m.sku}</span></td>
                    <td className="px-3 py-1.5">{m.typeLabel}</td>
                    <td className={`px-3 py-1.5 text-right font-medium ${m.quantity < 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                      {m.quantity > 0 ? '+' : ''}{formatNumber(m.quantity)} {m.unit}
                    </td>
                    <td className="px-3 py-1.5 text-right">{formatNumber(m.balanceAfter)}</td>
                    <td className="px-3 py-1.5 text-xs text-slate-500">{m.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={data.meta.page}
            pageCount={data.meta.pageCount}
            total={data.meta.total}
            pageSize={filters.limit ?? 50}
            onPage={(page) => setFilters((f) => ({ ...f, page }))}
            onPageSize={(limit) => setFilters((f) => ({ ...f, limit, page: 1 }))}
          />
        </>
      )}
    </div>
  );
}
