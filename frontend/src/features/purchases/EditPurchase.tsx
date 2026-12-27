import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { fetchAuditLogs } from '../../api/audit.api';
import { updatePurchase, type PurchaseOrder } from '../../api/purchases.api';
import { useLeaveGuard } from '../../hooks/useLeaveGuard';
import { useSuppliers } from '../../hooks/useReferenceData';
import { formatDate, formatMoney, formatNumber, isoDay } from '../../lib/format';
import { stockQtyUnit } from '../../lib/plateLabel';
import { purchaseChanges } from '../../lib/purchaseChanges';
import { apiErrorMessage, toast } from '../../lib/toast';

/** Alım düzeltilince değişebilen listeler: alış maliyeti, kâr, fiyat önerisi, raporlar. */
const AFTER_EDIT_KEYS = [
  'purchases',
  'plate-costs',
  'plate-pricing',
  'plate-prices',
  'price-compare',
  'price-rules',
  'retail-suggestions',
  'dashboard',
  'profit-analysis',
  'waste',
  'audit',
];

/** Kayıtlı alımı düzeltme (yalnız yönetici): fiyat, tedarikçi, tarih, not. Stok değişmez. */
export function EditPurchaseForm({ order, onDone }: { order: PurchaseOrder; onDone: () => void }) {
  const qc = useQueryClient();
  const { data: suppliers } = useSuppliers();
  const [supplierId, setSupplierId] = useState(order.supplierId);
  const [day, setDay] = useState(isoDay(order.purchaseDate) ?? '');
  const [note, setNote] = useState(order.note ?? '');
  const [prices, setPrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(order.items.map((i) => [i.id, String(Number(i.unitPrice))])),
  );
  const input = purchaseChanges(order, { supplierId, day, note, prices });
  const invalid = order.items.some((i) => !(prices[i.id]?.trim() && Number(prices[i.id]) >= 0));
  const total = order.items.reduce((s, i) => s + Number(i.quantity) * (Number(prices[i.id]) || 0), 0);

  const mut = useMutation({
    mutationFn: () => updatePurchase(order.id, input!),
    onSuccess: () => {
      toast.success('Alım düzeltildi', 'Stok değişmedi; stok değeri ve kâr yeni fiyata göre hesaplanır.');
      onDone();
    },
    onSettled: () => {
      for (const k of AFTER_EDIT_KEYS) void qc.invalidateQueries({ queryKey: [k] });
    },
  });

  const ref = useRef<HTMLDivElement>(null);
  useLeaveGuard(ref); // (kaydedilmemiş değişiklik: çıkarken sorulur)
  return (
    <div ref={ref} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-700 dark:bg-slate-900/40">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <label className="block min-w-0">
          <span className="label">Tedarikçi</span>
          <select className="input" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
            {!suppliers?.some((s) => s.id === order.supplierId) && (
              <option value={order.supplierId}>{order.supplier?.name ?? '—'}</option>
            )}
            {suppliers?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block min-w-0">
          <span className="label">Alım tarihi</span>
          <input className="input" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        </label>
        <label className="block min-w-0">
          <span className="label">Not (ops.)</span>
          <input className="input" maxLength={1000} placeholder="İrsaliye no vb." value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      {order.items.map((it) => (
        <label key={it.id} className="grid grid-cols-[1fr_9rem] items-end gap-2">
          <span className="min-w-0 text-xs text-slate-600 dark:text-slate-300">
            <span className="block break-words font-medium">{it.plate?.name ?? '—'}</span>
            {formatNumber(it.quantity)} {stockQtyUnit(it.plate?.measurementType)} · şu an {formatMoney(it.unitPrice, order.currency)}
          </span>
          <span className="block min-w-0">
            <span className="label">Birim alış fiyatı</span>
            <input
              className="input text-right tabular-nums"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={prices[it.id] ?? ''}
              onChange={(e) => setPrices((p) => ({ ...p, [it.id]: e.target.value }))}
            />
          </span>
        </label>
      ))}
      <p className="text-xs text-slate-500">
        Kalem toplamı: <b className="tabular-nums">{formatMoney(total, order.currency)}</b> (şu an{' '}
        {formatMoney(order.items.reduce((s, i) => s + Number(i.lineTotal), 0), order.currency)}). Adet değişmez, stok yerinde kalır;
        bu maldan yapılmış geçmiş satışların kârı yeni fiyata göre değişir.
      </p>
      {mut.isError && (
        <p role="alert" className="text-sm text-red-600">
          {apiErrorMessage(mut.error)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary btn-sm" disabled={!input || invalid || mut.isPending} onClick={() => mut.mutate()}>
          {mut.isPending ? 'Kaydediliyor…' : 'Düzeltmeyi kaydet'}
        </button>
        <button className="btn-secondary btn-sm" disabled={mut.isPending} onClick={onDone}>
          Vazgeç
        </button>
      </div>
    </div>
  );
}

/** Alımda yapılan düzeltmeler: kim, ne zaman, neyi (eski → yeni). */
export function PurchaseHistory({ id }: { id: string }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['audit', 'purchases', id],
    queryFn: () => fetchAuditLogs({ entity: 'purchases', entityId: id, action: 'update', limit: 50 }),
  });
  if (isLoading) return <p className="text-xs text-slate-400">Yükleniyor…</p>;
  if (isError) return <p className="text-xs text-red-600">Geçmiş alınamadı.</p>;
  if (!data?.items.length) return <p className="text-xs text-slate-500">Bu alımda düzeltme yapılmamış.</p>;
  return (
    <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
      {data.items.map((e) => (
        <li key={e.id}>
          <b>{formatDate(isoDay(e.createdAt))}</b> · {e.userName ?? '—'} · {e.summary?.replace(/^Alım düzeltildi · /, '')}
        </li>
      ))}
    </ul>
  );
}
