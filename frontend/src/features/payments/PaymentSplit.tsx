import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { fetchDayRates } from '../../api/currency.api';
import { NumberInput } from '../../components/ui/NumberInput';
import { useMoney } from '../../hooks/useMoney';
import { formatMoney, todayIso } from '../../lib/format';
import { addTo, allocate, balancesText, currencySymbol, round2, sortCurrencies, totalIn, type Allocation, type Balances } from '../../lib/money';

/**
 * Tahsilatın borçlara dağılımı. Kur, tahsilat gününün kurudur; kur ve paylar ekranda değiştirilebilir. Müşteri, tutar,
 * birim ya da tarih değişince dağılım baştan hesaplanır.
 */
export function usePaymentSplit({ credit, currency, debts, date, customerId }: { credit: number; currency: string; debts: Balances; date?: string; customerId: string }) {
  const { rates: now } = useMoney();
  const past = !!date && date !== todayIso();
  const { data: dayRates } = useQuery({ queryKey: ['day-rates', date], queryFn: () => fetchDayRates(date!), enabled: past, staleTime: 5 * 60_000 });
  const rates = past ? (dayRates ?? now) : now;
  const [ownRates, setOwnRates] = useState<Record<string, number>>({});
  const [paid, setPaid] = useState<Record<string, number> | null>(null);
  useEffect(() => setPaid(null), [credit, currency, customerId]);
  useEffect(() => setOwnRates({}), [currency, customerId, date]);

  const rateOf = (c: string) => ownRates[c] ?? (rates[c] && rates[currency] ? Number((rates[c] / rates[currency]).toPrecision(8)) : 0);
  const wanted = paid && Object.entries(paid).map(([c, v]) => ({ currency: c, paid: v, rate: rateOf(c) }));
  const allocations: Allocation[] = credit > 0 ? allocate(round2(credit), currency, debts, rateOf, wanted) : [];
  const left = allocations.reduce((b, a) => addTo(b, a.currency, -a.amount), debts);
  const sum = round2(allocations.reduce((s, a) => s + a.paid, 0));
  /** Başka birimdeki borç da varsa dağılım gösterilir. */
  const shown = Object.keys(debts).some((c) => c !== currency && debts[c] > 0);
  const missingRate = Object.keys(debts).filter((c) => debts[c] > 0 && c !== currency && !(rateOf(c) > 0));
  return {
    shown,
    allocations,
    /** Kayıttan sonra kalacak bakiyeler. */
    left,
    rateOf,
    missingRate,
    valid: credit <= 0 || (Math.abs(sum - round2(credit)) < 0.005 && allocations.every((a) => a.rate > 0)),
    sum,
    /** Kayda gönderilecek dağılım: ekranda görülen kur ve paylar aynen yazılır. */
    payload: shown && allocations.length ? allocations.map(({ currency: c, paid: p, rate }) => ({ currency: c, paid: p, rate })) : undefined,
    /** Bütün borcun tahsilat birimindeki karşılığı. */
    fullDebt: useMemo(() => {
      const all: Record<string, number> = { ...rates };
      for (const [c, r] of Object.entries(ownRates)) if (rates[currency]) all[c] = r * rates[currency];
      return totalIn(Object.fromEntries(Object.entries(debts).filter(([, v]) => v > 0)), currency, all);
    }, [debts, currency, rates, ownRates]),
    setRate: (c: string, r: number) => setOwnRates((o) => ({ ...o, [c]: r })),
    setShare: (c: string, v: number) => {
      // Payı değişen dışındaki para öbür borçlara (sırayla), artanı tahsilatın kendi birimine kalır.
      const share = Math.min(round2(credit), Math.max(0, v));
      const others = Object.fromEntries(Object.entries(debts).filter(([k]) => k !== c));
      const rest = round2(credit - share);
      const next: Record<string, number> = { [c]: share };
      for (const a of rest > 0 ? allocate(rest, currency, others, rateOf) : []) next[a.currency] = round2((next[a.currency] ?? 0) + a.paid);
      setPaid(next);
    },
    reset: () => setPaid(null),
    edited: !!paid,
  };
}

export type PaymentSplit = ReturnType<typeof usePaymentSplit>;

/** Paranın hangi borca, hangi kurla düşeceği; kaydetmeden önce görülür ve değiştirilir. */
export function PaymentSplitPanel({ split, debts, currency, credit }: { split: PaymentSplit; debts: Balances; currency: string; credit: number }) {
  if (!split.shown) return null;
  const rows = sortCurrencies([...new Set([...Object.keys(debts).filter((c) => debts[c] > 0), ...split.allocations.map((a) => a.currency)])]);
  const sign = currencySymbol(currency);
  return (
    <section className="space-y-2 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700" aria-label="Paranın borçlara dağılımı">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">Hangi borçtan düşecek</h3>
        {split.edited && (
          <button type="button" className="text-xs text-blue-600 hover:underline" onClick={split.reset}>
            Otomatik dağıt
          </button>
        )}
      </div>
      <ul className="space-y-2">
        {rows.map((c) => {
          const a = split.allocations.find((x) => x.currency === c);
          const rate = split.rateOf(c);
          return (
            <li key={c} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_8rem_8rem_1fr]">
              <span className="col-span-2 sm:col-span-1 sm:pb-2">
                <b>{debts[c] > 0 ? formatMoney(debts[c], c) : currencySymbol(c)}</b> {debts[c] > 0 ? 'borç' : 'alacak olarak'}
              </span>
              <label className="block min-w-0">
                <span className="label">Ayrılan ({sign})</span>
                <NumberInput money className="input" inputMode="decimal" min={0} value={a?.paid ?? ''} onChange={(e) => split.setShare(c, Number(e.target.value) || 0)} />
              </label>
              {c === currency ? (
                <span className="hidden sm:block" />
              ) : (
                <label className="block min-w-0">
                  <span className="label">Kur (1 {currencySymbol(c)} = ? {sign})</span>
                  <NumberInput className="input" inputMode="decimal" min={0} value={rate || ''} onChange={(e) => split.setRate(c, Number(e.target.value) || 0)} />
                </label>
              )}
              <span className="col-span-2 tabular-nums text-slate-600 sm:col-span-1 sm:pb-2 dark:text-slate-300">
                {a ? (
                  <>
                    <b>{formatMoney(a.amount, c)}</b> düşer
                  </>
                ) : (
                  'düşmez'
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {split.missingRate.length > 0 && <p className="text-xs text-amber-700 dark:text-amber-300">{split.missingRate.join(', ')} için kur yok; kuru yazın.</p>}
      {!split.valid && (
        <p role="alert" className="text-xs text-red-600">
          Dağıtılan {formatMoney(split.sum, currency)}, tahsilat {formatMoney(credit, currency)}. İkisi eşit olmalı.
        </p>
      )}
      {credit > 0 && (
        <p className="text-slate-600 dark:text-slate-300" aria-live="polite">
          Kalan bakiye: <b>{balancesText(split.left, currency)}</b>
        </p>
      )}
    </section>
  );
}
