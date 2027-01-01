import { SkeletonLines } from '../../components/ui/Loading';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { fetchAuditLogs } from '../../api/audit.api';
import { fetchPurchaseUndo, undoPurchase, updatePurchase, type PurchaseOrder } from '../../api/purchases.api';
import { useLeaveGuard } from '../../hooks/useLeaveGuard';
import { useSuppliers } from '../../hooks/useReferenceData';
import { formatDate, formatMoney, formatNumber, isoDay } from '../../lib/format';
import { stockQtyUnit } from '../../lib/plateLabel';
import { lineUnitPrice } from '../../lib/lineUnitPrice';
import { purchaseChanges } from '../../lib/purchaseChanges';
import { apiErrorMessage, toast } from '../../lib/toast';
import { PaymentChoice } from './PaymentChoice';
import { NumberInput } from '../../components/ui/NumberInput';

/** Geri almada ve adet düzeltmede stok da değişir. */
const STOCK_KEYS = ['plates', 'plate', 'plate-stock-levels', 'stock-movements', 'purchase-undo'];

/** Alım düzeltilince değişebilen listeler: alış maliyeti, kâr, fiyat önerisi, raporlar. */
const AFTER_EDIT_KEYS = [
  'purchases',
  'suppliers', // hesabı yeniden açılan silinmiş tedarikçi listeye döner
  'supplier-accounts',
  'morning-summary-preview',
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

/** Kayıtlı alımı düzeltme (yalnız yönetici): adet, fiyat, tedarikçi, tarih, not. */
export function EditPurchaseForm({ order, onDone }: { order: PurchaseOrder; onDone: () => void }) {
  const qc = useQueryClient();
  const { data: suppliers } = useSuppliers();
  const [supplierId, setSupplierId] = useState(order.supplierId);
  const [day, setDay] = useState(isoDay(order.purchaseDate) ?? '');
  const [note, setNote] = useState(order.note ?? '');
  const [onCredit, setOnCredit] = useState(!!order.onCredit);
  const [term, setTerm] = useState(order.onCredit && order.paymentTermDays ? String(order.paymentTermDays) : '');
  const [prices, setPrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(order.items.map((i) => [i.id, String(lineUnitPrice(i))])),
  );
  const [quantities, setQuantities] = useState<Record<string, string>>(() =>
    Object.fromEntries(order.items.map((i) => [i.id, String(Number(i.quantity))])),
  );
  const input = purchaseChanges(order, { supplierId, day, onCredit, term, note, prices, quantities });
  const stockChanges = !!input?.items?.some((i) => i.quantity !== undefined);
  const allZero = order.items.every((i) => Number(quantities[i.id]) === 0);
  const bad = (v?: string) => !(v?.trim() && Number(v) >= 0);
  const invalid = allZero || order.items.some((i) => bad(prices[i.id]) || bad(quantities[i.id]));
  const total = order.items.reduce((s, i) => s + (Number(quantities[i.id]) || 0) * (Number(prices[i.id]) || 0), 0);

  const mut = useMutation({
    mutationFn: () => updatePurchase(order.id, input!),
    onSuccess: () => {
      toast.success(
        'Alım düzeltildi',
        stockChanges ? 'Stok aradaki fark kadar değişti.' : 'Stok değişmedi; stok değeri ve kâr yeni fiyata göre hesaplanır.',
      );
      onDone();
    },
    onSettled: () => {
      for (const k of stockChanges ? [...AFTER_EDIT_KEYS, ...STOCK_KEYS] : AFTER_EDIT_KEYS) void qc.invalidateQueries({ queryKey: [k] });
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
        <PaymentChoice onCredit={onCredit} term={term} onCreditChange={setOnCredit} onTermChange={setTerm} />
      </div>
      {order.items.map((it) => (
        <div key={it.id} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_7rem_9rem]">
          <span className="col-span-2 min-w-0 text-xs sm:col-span-1 text-slate-600 dark:text-slate-300">
            <span className="block break-words font-medium">{it.plate?.name ?? '—'}</span>
            {formatNumber(it.quantity)} {stockQtyUnit(it.plate?.measurementType)} · şu an {formatMoney(lineUnitPrice(it), order.currency, 4)}
          </span>
          <label className="block min-w-0">
            <span className="label">Miktar ({stockQtyUnit(it.plate?.measurementType)})</span>
            <NumberInput
              className="input text-right tabular-nums"
              inputMode="decimal"
              min={0}
              step={it.plate?.measurementType === 'area' ? 1 : 'any'}
              value={quantities[it.id] ?? ''}
              onChange={(e) => setQuantities((p) => ({ ...p, [it.id]: e.target.value }))}
            />
          </label>
          <label className="block min-w-0">
            <span className="label">Birim alış fiyatı</span>
            <NumberInput
              money
              className="input text-right tabular-nums"
              inputMode="decimal"
              min={0}
              step="any"
              value={prices[it.id] ?? ''}
              onChange={(e) => setPrices((p) => ({ ...p, [it.id]: e.target.value }))}
            />
          </label>
        </div>
      ))}
      <p className="text-xs text-slate-500">
        Kalem toplamı: <b className="tabular-nums">{formatMoney(total, order.currency)}</b> (şu an{' '}
        {formatMoney(order.items.reduce((s, i) => s + Number(i.lineTotal), 0), order.currency)}). Miktarı
        değiştirirseniz stok da aradaki fark kadar değişir (0 kalemi alımdan çıkarır). Bu maldan yapılmış geçmiş satışların
        kârı yeni fiyata göre değişir.
      </p>
      {allZero && <p className="text-sm text-amber-700 dark:text-amber-400">Hiç mal kalmıyor; bunun yerine "Geri al" kullanın.</p>}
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

const UNIT = { sheet: 'tabaka', length: 'metre', piece: 'adet' } as const;

/** Alımı geri alma: önce neyin stoktan çıkacağını, neyin kullanıldığını gösterir (yalnız yönetici). */
export function UndoPurchasePanel({ order, onDone }: { order: PurchaseOrder; onDone: () => void }) {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ['purchase-undo', order.id],
    queryFn: () => fetchPurchaseUndo(order.id),
    staleTime: 0,
    gcTime: 0,
  });
  const mut = useMutation({
    mutationFn: (expected: number) => undoPurchase(order.id, expected),
    onSuccess: (r) => {
      toast.success(
        r.removed ? 'Alım geri alındı' : 'Kalan mal geri alındı',
        r.removed ? 'Gelen mal stoktan çıktı, alım listeden kalktı.' : 'Alımda yalnız kullanılmış mal kaldı.',
      );
      onDone();
    },
    onSettled: () => {
      for (const k of [...AFTER_EDIT_KEYS, ...STOCK_KEYS]) void qc.invalidateQueries({ queryKey: [k] });
    },
  });
  const err = error ?? mut.error;
  return (
    <div className="space-y-2 rounded-xl border border-red-200 bg-red-50/50 p-3 text-sm dark:border-red-900 dark:bg-red-950/20">
      {isLoading && <p className="text-slate-500">Stok kontrol ediliyor…</p>}
      {err && (
        <p role="alert" className="text-red-600">
          {apiErrorMessage(err)}
        </p>
      )}
      {data && (
        <>
          <p className="font-medium">
            {data.full
              ? 'Gelen malın tamamı yerinde. Geri alırsanız stoktan çıkar ve alım listeden kalkar.'
              : data.returnable > 0
                ? 'Malın bir kısmı kullanılmış. Yalnız kalanı geri alabilirsiniz; kullanılan kısım alımda kalır.'
                : 'Bu alımın malı kullanılmış; geri alınacak bir şey kalmamış.'}
          </p>
          <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
            {data.lines.map((l) => (
              <li key={l.itemId}>
                <b>{l.name}</b>: {formatNumber(l.quantity)} {UNIT[l.unit]} alındı, {formatNumber(l.returnable)} {UNIT[l.unit]}{' '}
                stoktan çıkacak
                {l.used.length > 0 && (
                  <ul className="ml-4 list-disc">
                    {l.used.slice(0, 20).map((u) => (
                      <li key={u}>{u}</li>
                    ))}
                    {l.used.length > 20 && <li>ve {l.used.length - 20} tabaka daha</li>}
                  </ul>
                )}
              </li>
            ))}
          </ul>
          <p className="text-xs text-slate-500">Satışlara ve işlere dokunulmaz. Geri alınan alım yeniden getirilemez, yeniden girilir.</p>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {data && data.returnable > 0 && (
          <button className="btn-danger btn-sm" disabled={mut.isPending} onClick={() => mut.mutate(data.returnable)}>
            {mut.isPending ? 'Geri alınıyor…' : data.full ? 'Alımı geri al' : 'Kalanı geri al'}
          </button>
        )}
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
  if (isLoading) return <SkeletonLines />;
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
