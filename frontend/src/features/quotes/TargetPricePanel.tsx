import { useMemo } from 'react';
import { solveTargetPrice, type TargetResult } from '../../lib/targetPrice';
import { NumberInput } from '../../components/ui/NumberInput';
import { formatMoney } from '../../lib/format';

const money = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' });

export interface TargetRow {
  name: string;
  unitPrice: number;
  /** "m²", "saat" … */
  unitLabel: string;
  measure: number;
  locked: boolean;
}

/** Nihai fiyatın neden uygulanamadığı (kullanıcı metni). */
export function targetProblem(r: TargetResult): string | null {
  if (r.ok) return null;
  switch (r.reason) {
    case 'no-target':
      return null;
    case 'no-free-line':
      return 'Bütün kalemler sabit: fiyatı değişebilecek en az bir kalemin kilidini açın.';
    case 'no-measure':
      return 'Sabit olmayan kalemlerde ölçü/miktar yok: önce ebat, süre ya da miktarı girin.';
    case 'locked-exceed':
      return `Sabit kalemler tek başına ${money.format(r.lockedTotal)}: nihai fiyat bundan büyük olmalı.`;
  }
}

/**
 * 🎯 Nihai fiyat: KDV hariç toplamı yaz, sabit kalacak kalemleri kilitle; diğer kalemlerin birim fiyatı aynı
 * oranda değişir. Uygulamadan önce kalem kalem yeni fiyat görünür.
 */
export function TargetPricePanel({
  rows,
  currentTotal,
  target,
  onTarget,
  totalOf,
  onToggleLock,
  onApply,
  onClose,
}: {
  rows: TargetRow[];
  /** Teklifin şu anki KDV hariç toplamı (kombinasyon indirimi düşülmüş). */
  currentTotal: number;
  target: string;
  onTarget: (v: string) => void;
  totalOf: (prices: number[]) => number;
  onToggleLock: (index: number) => void;
  onApply: (prices: number[], target: number, total: number) => void;
  onClose: () => void;
}) {
  const value = Number(target) || 0;
  const key = JSON.stringify(rows.map((r) => [r.unitPrice, r.measure, r.locked]));
  const result = useMemo(
    () => solveTargetPrice(rows, value, totalOf),
    // totalOf her çizimde yeni işlevdir; sonucu etkileyen her şey fiyat, ölçü, kilit ve şu anki toplamdadır.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, value, currentTotal],
  );
  const problem = targetProblem(result);
  const exact = result.ok && result.difference === 0;

  return (
    <section
      aria-label="Nihai fiyat"
      className="space-y-3 rounded-xl border border-indigo-300 bg-indigo-50/60 p-3 dark:border-indigo-800 dark:bg-indigo-950/30"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold text-slate-900">🎯 Nihai fiyat</h3>
          <p className="text-xs text-slate-500">
            Sabit kalacak kalemleri kilitleyin; diğerlerinin birim fiyatı aynı oranda değişir. Tutarlar KDV hariçtir.
          </p>
        </div>
        <button type="button" className="btn-ghost btn-sm shrink-0" aria-label="Nihai fiyatı kapat" onClick={onClose}>
          ✕
        </button>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="block min-w-0">
          <span className="label">Nihai fiyat (KDV hariç, TL)</span>
          <NumberInput
            money
            className="input !w-44 text-lg font-semibold"
            inputMode="decimal"
            min={0}
            step="any"
            autoFocus
            placeholder={String(Math.round(currentTotal))}
            value={target}
            onChange={(e) => onTarget(e.target.value)}
          />
        </label>
        <p className="pb-2 text-sm text-slate-600 tabular-nums">
          Şu an {money.format(currentTotal)}
          {value > 0 && currentTotal > 0 && Math.abs(value - currentTotal) >= 0.005 && (
            <span className="ml-2 font-medium">
              ({value > currentTotal ? '+' : '−'}
              {money.format(Math.abs(value - currentTotal))})
            </span>
          )}
        </p>
      </div>

      <ul className="divide-y divide-indigo-100 rounded-lg border border-indigo-100 bg-white text-sm dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-900">
        {rows.map((r, i) => {
          const next = result.ok ? result.prices[i] : r.unitPrice;
          const changed = result.ok && next !== r.unitPrice;
          return (
            <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2.5 py-1.5">
              <button
                type="button"
                className={`btn-sm shrink-0 rounded-lg border px-2 text-xs font-medium ${
                  r.locked
                    ? 'border-indigo-600 bg-indigo-600 text-white'
                    : 'border-slate-300 bg-white text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
                aria-pressed={r.locked}
                aria-label={`${i + 1}. kalemin fiyatı sabit kalsın`}
                onClick={() => onToggleLock(i)}
              >
                {r.locked ? '🔒 Sabit' : '🔓 Değişir'}
              </button>
              <span className="min-w-0 flex-1 basis-40 truncate" title={r.name}>
                {i + 1}. {r.name}
              </span>
              <span className="ml-auto text-right tabular-nums">
                <span className={changed ? 'text-xs text-slate-400 line-through' : 'text-slate-600'}>
                  {formatMoney(r.unitPrice, 'TRY', 4)}
                </span>
                {changed && <span className="ml-2 font-semibold text-indigo-700 dark:text-indigo-300">{money.format(next)}</span>}
                <span className="text-xs text-slate-500">/{r.unitLabel}</span>
              </span>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 flex-1 text-sm" aria-live="polite">
          {problem ? (
            <span className="text-amber-700 dark:text-amber-300">{problem}</span>
          ) : result.ok ? (
            <>
              Yeni toplam: <b className="tabular-nums">{money.format(result.total)}</b>
              {!exact && (
                <span className="block text-xs text-amber-700 dark:text-amber-300">
                  Birim fiyatlar iki haneli olduğundan tam {money.format(value)} olmuyor; en yakını {money.format(result.total)} (
                  {result.difference > 0 ? '+' : '−'}
                  {money.format(Math.abs(result.difference))}).
                </span>
              )}
            </>
          ) : (
            <span className="text-slate-500">Nihai fiyatı yazın; yeni birim fiyatlar burada görünür.</span>
          )}
        </p>
        <button
          type="button"
          className="btn-primary"
          disabled={!result.ok}
          onClick={() => result.ok && onApply(result.prices, value, result.total)}
        >
          Uygula
        </button>
      </div>
    </section>
  );
}
