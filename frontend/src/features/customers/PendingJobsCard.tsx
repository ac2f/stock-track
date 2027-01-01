import { useState } from 'react';
import type { PendingJobs } from '../../api/customers.api';
import { formatMoney } from '../../lib/format';
import { addTo, balancesText, type Balances } from '../../lib/money';

const KEY = 'st_statement_pending';
/** Çok işi olan caride liste uzamasın: kalanı düğmeyle açılır (PDF ve CSV'de hepsi çıkar). */
const FIRST = 8;

/** "Bekleyen işleri göster" seçimi bu cihazda hatırlanır (varsayılan açık). */
export function useShowPending() {
  const [on, set] = useState(() => localStorage.getItem(KEY) !== '0');
  return [
    on,
    (v: boolean) => {
      localStorage.setItem(KEY, v ? '1' : '0');
      set(v);
    },
  ] as const;
}

/** Borcun altında küçük not: iş bitince yazılacak tutar. */
export function PendingHint({ totals }: { totals?: Balances }) {
  if (!totals || !Object.keys(totals).length) return null;
  return (
    <span className="block text-right text-xs font-normal tabular-nums text-slate-500" title="Bekleyen işler: iş bitince borç yazılacak">
      ⏳ +{balancesText(totals)} bekleyen
    </span>
  );
}

/** Bitmemiş işlerin tutarı: bakiyeye girmez, iş tamamlanınca borç yazılır. */
export function PendingJobsCard({ pending, balances, compact }: { pending: PendingJobs; balances: Balances; compact?: boolean }) {
  const [all, setAll] = useState(false);
  if (!pending.rows.length) return null;
  const totals = pending.totals ?? { TRY: pending.total };
  const after = Object.entries(totals).reduce((b, [c, v]) => addTo(b, c, v), balances);
  const rows = all ? pending.rows : pending.rows.slice(0, FIRST);
  return (
    <section className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-600 dark:border-slate-600 dark:bg-slate-900/40 dark:text-slate-300">
      <h4 className="font-semibold">⏳ Bekleyen işler ({pending.rows.length})</h4>
      <p className="text-xs text-slate-500">Henüz borç yazılmadı; iş tamamlanınca bakiyeye eklenir.</p>
      {!compact && (
        <ul className="mt-1 divide-y divide-slate-200 dark:divide-slate-700">
          {rows.map((r, i) => (
            <li key={r.id ?? i} className="flex items-baseline justify-between gap-3 py-1.5">
              <span className="min-w-0 break-words">
                {r.text}
                <span className="block text-xs text-slate-500">
                  {[r.date.split('-').reverse().join('.'), r.quoteNo, r.inProgress ? 'yapılıyor' : ''].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className="shrink-0 tabular-nums">{formatMoney(r.amount, r.currency)}</span>
            </li>
          ))}
        </ul>
      )}
      {!compact && rows.length < pending.rows.length && (
        <button type="button" className="py-1.5 text-xs text-blue-700 hover:underline dark:text-blue-400" onClick={() => setAll(true)}>
          {pending.rows.length - rows.length} iş daha göster
        </button>
      )}
      <dl className="mt-1 space-y-0.5 border-t border-slate-200 pt-1.5 dark:border-slate-700">
        <div className="flex justify-between gap-3 font-semibold">
          <dt>Bekleyen toplam</dt>
          <dd className="tabular-nums">{balancesText(totals)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>İşler bitince toplam bakiye</dt>
          <dd className="tabular-nums">{balancesText(after)}</dd>
        </div>
      </dl>
    </section>
  );
}
