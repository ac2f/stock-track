import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchPriceEditWindow,
  fetchQuote,
  repriceQuote,
  setPriceEditWindow,
  type PriceEditWindow,
  type RepricePlan,
} from '../../api/quotes.api';
import { useAuth } from '../../context/AuthContext';
import { formatMoney, formatNumber } from '../../lib/format';
import { apiErrorMessage, toast } from '../../lib/toast';
import { Spinner, SkeletonLines } from '../../components/ui/Loading';
import type { Quote } from '../../types';
import { useSeed } from '../../hooks/useSeed';
import { NumberInput } from '../../components/ui/NumberInput';

const WINDOW_KEY = ['quotes', 'price-edit'] as const;

/** Pencerenin durumu ve kalan saniye (yerelde her saniye azalır; sunucu her istekte yine denetler). */
export function usePriceEditWindow(): { win: PriceEditWindow | undefined; secondsLeft: number } {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: WINDOW_KEY,
    queryFn: fetchPriceEditWindow,
    refetchInterval: (q) => (q.state.data?.open ? 30_000 : 120_000),
    staleTime: 10_000,
  });
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!data?.open) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [data?.open]);
  const secondsLeft = data?.open && data.until ? Math.max(0, Math.round((Date.parse(data.until) - now) / 1000)) : 0;
  useEffect(() => {
    if (data?.open && secondsLeft === 0) void qc.invalidateQueries({ queryKey: WINDOW_KEY });
  }, [data?.open, secondsLeft, qc]);
  return { win: data ? { ...data, open: data.open && secondsLeft > 0 } : undefined, secondsLeft };
}

export function mmss(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Teklif fiyatı düzeltilebilir mi: onaylı (kabul/dönüştürülmüş) ve son N günde onaylanmış. */
export function canRepriceQuote(
  quote: Pick<Quote, 'status' | 'acceptedAt' | 'convertedAt' | 'updatedAt' | 'createdAt'>,
  win: Pick<PriceEditWindow, 'open' | 'scopeDays'> | undefined,
  now = Date.now(),
): boolean {
  if (!win?.open) return false;
  if (quote.status !== 'accepted' && quote.status !== 'converted') return false;
  const ref = quote.acceptedAt ?? quote.convertedAt ?? quote.updatedAt ?? quote.createdAt;
  return !!ref && now - Date.parse(ref) <= win.scopeDays * 86_400_000;
}

/** Ayarlar bölümü: aç (10 dk) / kapat, geri sayım. */
export function PriceEditControl() {
  const qc = useQueryClient();
  const { isOwner, isShopAdmin } = useAuth();
  const { win, secondsLeft } = usePriceEditWindow();
  const mut = useMutation({
    mutationFn: (open: boolean) => setPriceEditWindow(open),
    onSuccess: (res) => {
      qc.setQueryData(WINDOW_KEY, res);
      toast.success(res.open ? `Fiyat düzeltme ${res.minutes} dakikalığına açıldı.` : 'Fiyat düzeltme kapatıldı.');
    },
    onError: (e) => toast.error(apiErrorMessage(e, 'Değiştirilemedi.')),
  });
  const allowed = isOwner || isShopAdmin;
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">
        Açıkken son {win?.scopeDays ?? 3} günde onaylanan tekliflerin kartında <b>💲 Fiyatları düzelt</b> düğmesi
        görünür. Yalnız birim fiyat değişir; satış, cari borç ve kuyruktaki işler (faturalanmışsa carisi de) yeni
        fiyata göre güncellenir. Tahsilat, stok ve tarihlere dokunulmaz. Her değişiklik Hareket Geçmişi'ne yazılır.
      </p>
      {win?.open ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm dark:bg-amber-950/30">
          <span className="font-semibold text-amber-800 dark:text-amber-200">
            Açık · kalan {mmss(secondsLeft)}
          </span>
          {win.openedBy && <span className="text-xs text-slate-500">({win.openedBy} açtı)</span>}
          <span className="flex-1" />
          <button className="btn-secondary btn-sm" disabled={!allowed || mut.isPending} onClick={() => mut.mutate(true)}>
            Süreyi yenile (10 dk)
          </button>
          <button className="btn-danger btn-sm" disabled={!allowed || mut.isPending} onClick={() => mut.mutate(false)}>
            Şimdi kapat
          </button>
        </div>
      ) : (
        <button
          className="btn-primary"
          disabled={!allowed || mut.isPending}
          title={allowed ? undefined : 'Yalnız işletme sahibi veya yönetici açabilir'}
          onClick={() => mut.mutate(true)}
        >
          {mut.isPending && <Spinner />}
          10 dakika için aç
        </button>
      )}
    </div>
  );
}

/** Teklifler ekranının üstünde: pencere açıkken uyarı + geri sayım. */
export function PriceEditBanner() {
  const { win, secondsLeft } = usePriceEditWindow();
  if (!win?.open) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100">
      <span aria-hidden>💲</span>
      <span>
        Onaylı teklif fiyat düzeltme <b>açık</b> — kalan <b>{mmss(secondsLeft)}</b>. Son {win.scopeDays} günde onaylanan
        tekliflerde "Fiyatları düzelt" kullanılabilir.
      </span>
    </div>
  );
}

const signed = (n: number) => `${n > 0 ? '+' : ''}${formatMoney(n)}`;

/** Onaylı teklifte kalem kalem birim fiyat düzeltme: önizle → kaydet. */
export function RepriceDialog({ quoteId, onClose }: { quoteId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const { secondsLeft, win } = usePriceEditWindow();
  const { data: quote, isLoading } = useQuery({ queryKey: ['quotes', 'one', quoteId], queryFn: () => fetchQuote(quoteId) });
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [plan, setPlan] = useState<RepricePlan | null>(null);
  // Toplam fiyatlı teklif: tek tutar düzeltilir (KDV biçimi teklifteki gibi).
  const totalOnly = !!quote?.totalOnly;
  const [total, setTotal] = useState('');
  const newTotal = Number(total.replace(',', '.'));
  useSeed(quote && String(Number(quote.subtotal)), setTotal);

  useSeed(quote && Object.fromEntries(quote.items.map((i) => [i.id, String(Number(i.unitPrice))])), setPrices);

  const lines = useMemo(
    () =>
      // Yalnız değiştirilen satırlar gider: hepsi gitse, başkasının bu arada düzelttiği satır eski fiyatına dönerdi.
      (quote?.items ?? [])
        .map((i) => ({ itemId: i.id, unitPrice: Number(String(prices[i.id] ?? i.unitPrice).replace(',', '.')), old: Number(i.unitPrice) }))
        .filter((l) => l.unitPrice !== l.old)
        .map(({ itemId, unitPrice }) => ({ itemId, unitPrice })),
    [quote, prices],
  );
  const invalid = totalOnly ? !(newTotal > 0) : lines.some((l) => !(l.unitPrice >= 0));
  const dirty = totalOnly ? newTotal !== Number(quote?.subtotal) : (quote?.items ?? []).some((i) => Number(String(prices[i.id] ?? '').replace(',', '.')) !== Number(i.unitPrice));

  const previewMut = useMutation({
    mutationFn: () => repriceQuote(quoteId, totalOnly ? [] : lines, true, totalOnly ? newTotal : undefined),
    onSuccess: setPlan,
    onError: (e) => toast.error(apiErrorMessage(e, 'Önizleme yapılamadı.')),
  });
  const applyMut = useMutation({
    mutationFn: () => repriceQuote(quoteId, totalOnly ? [] : lines, false, totalOnly ? newTotal : undefined),
    onSuccess: (res) => {
      for (const k of [['quotes'], ['processing'], ['customers'], ['ledger'], ['sales'], ['payments']]) {
        void qc.invalidateQueries({ queryKey: k });
      }
      toast.success(`${res.quoteNo}: toplam ${formatMoney(res.oldTotal)} → ${formatMoney(res.newTotal)}`);
      onClose();
    },
    onError: (e) => toast.error(apiErrorMessage(e, 'Kaydedilemedi.')),
  });

  // Fiyat değişince eski önizleme geçersiz.
  useEffect(() => setPlan(null), [prices, total]);

  return (
    <div className="animate-fade fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/60 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Fiyatları düzelt">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl dark:bg-slate-800">
        <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-700">
          <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">
            💲 Fiyatları düzelt {quote ? `· ${quote.quoteNo} · ${quote.buyerCustomer?.name ?? ''}` : ''}
          </h2>
          <span className={`text-xs font-semibold ${win?.open ? 'text-amber-700' : 'text-red-600'}`}>
            {win?.open ? `kalan ${mmss(secondsLeft)}` : 'süre doldu'}
          </span>
          <button className="btn-ghost btn-sm" onClick={onClose} aria-label="Kapat">
            ✕
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {isLoading && <SkeletonLines rows={5} />}
          {quote && (
            <>
              <p className="text-xs text-slate-500">
                {totalOnly ? 'Yalnız toplam fiyat değişir' : 'Yalnız birim fiyat değişir'}; miktar, ebat ve malzeme aynı kalır. Kaydetmeden önce “Önizle” ile toplamı ve
                cari etkisini görün.
              </p>
              {totalOnly && (
                <label className="block">
                  <span className="label">
                    Toplam (₺){quote.vatMode === 'excluded' ? ', KDV hariç' : quote.vatMode === 'included' ? ', KDV dahil' : ''}
                  </span>
                  <NumberInput className="input !w-48" inputMode="decimal" min={0} step="any" value={total} onChange={(e) => setTotal(e.target.value)} />
                </label>
              )}
              {!totalOnly && <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-700 dark:border-slate-700">
                {quote.items.map((it) => {
                  const row = plan?.items.find((p) => p.id === it.id);
                  return (
                    <div key={it.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{it.displayName ?? it.itemName ?? it.plate?.name ?? 'Kalem'}</div>
                        <div className="text-xs text-slate-500">
                          {formatNumber(Number(it.quantity), 2)} × {formatMoney(it.unitPrice, 'TRY', 4)} = {formatMoney(Number(it.lineTotal))}
                          {row && row.newLineTotal !== row.oldLineTotal && (
                            <span className="ml-1 font-semibold text-amber-700"> → {formatMoney(row.newLineTotal)}</span>
                          )}
                        </div>
                      </div>
                      <label className="w-36 shrink-0">
                        <span className="sr-only">Yeni birim fiyat</span>
                        <NumberInput
                          className="input text-right"
                          inputMode="decimal"
                          min={0}
                          step="any"
                          value={prices[it.id] ?? ''}
                          onChange={(e) => setPrices((p) => ({ ...p, [it.id]: e.target.value }))}
                        />
                      </label>
                    </div>
                  );
                })}
              </div>}

              {plan && (
                <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-900/40">
                  <div className="flex justify-between">
                    <span>Teklif toplamı</span>
                    <b>
                      {formatMoney(plan.oldTotal)} → {formatMoney(plan.newTotal)}
                    </b>
                  </div>
                  {plan.sale && !totalOnly && (
                    <div className="flex justify-between text-slate-600">
                      <span>Satış</span>
                      <span>
                        {formatMoney(plan.sale.oldTotal)} → {formatMoney(plan.sale.newTotal)}
                      </span>
                    </div>
                  )}
                  {!totalOnly && plan.jobs.map((j) => (
                    <div key={j.id} className="flex justify-between text-slate-600">
                      <span className="truncate">
                        Kuyruk: {j.title} {j.billed ? '(faturalandı)' : ''}
                      </span>
                      <span>
                        {formatMoney(j.oldTotal)} → {formatMoney(j.newTotal)}
                      </span>
                    </div>
                  ))}
                  {plan.ledger.length > 0 ? (
                    plan.ledger.map((l) => (
                      <div key={l.customerId} className="flex justify-between font-medium">
                        <span>Cari: {l.name}</span>
                        <span className={l.delta > 0 ? 'text-red-600' : 'text-emerald-600'}>{signed(l.delta)}</span>
                      </div>
                    ))
                  ) : (
                    <div className="text-xs text-slate-500">Cari şimdi değişmez ({totalOnly ? 'işlerin hepsi bitince yeni toplam yazılır' : 'iş tamamlanınca yeni fiyatla faturalanır'}).</div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
        <div className="flex gap-2 border-t border-slate-200 px-4 py-3 dark:border-slate-700">
          <button className="btn-secondary flex-1" disabled={!quote || invalid || !dirty || previewMut.isPending} onClick={() => previewMut.mutate()}>
            {previewMut.isPending && <Spinner />}
            Önizle
          </button>
          <button
            className="btn-primary flex-1"
            disabled={!plan || invalid || !win?.open || applyMut.isPending}
            title={plan ? undefined : 'Önce önizleyin'}
            onClick={() => applyMut.mutate()}
          >
            {applyMut.isPending && <Spinner />}
            Kaydet
          </button>
        </div>
      </div>
    </div>
  );
}
