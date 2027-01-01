import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { fetchCurrencySettings } from '../api/currency.api';
import { formatMoney } from '../lib/format';
import { convertMoney, LEDGER_CURRENCY, totalIn, type Balances, type Rates } from '../lib/money';

const KEY = 'st_view_currency';
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
const readView = () => localStorage.getItem(KEY) ?? '';

/**
 * İşletmenin para tercihleri, güncel kurlar ve bu cihazdaki görüntüleme birimi. Görüntüleme birimi kayıtları
 * değiştirmez: listelerde "≈" karşılığı, raporlarda bütün rakamları o birimde gösterir.
 */
export function useMoney() {
  const { data } = useQuery({
    queryKey: ['currency-settings'],
    queryFn: fetchCurrencySettings,
    staleTime: 5 * 60_000,
    refetchInterval: 10 * 60_000,
    meta: { ambient: true },
  });
  const chosen = useSyncExternalStore(subscribe, readView);
  const rates = useMemo<Rates>(
    () => Object.fromEntries([[LEDGER_CURRENCY, 1], ...(data?.rates ?? []).filter((r) => r.rate).map((r) => [r.currency, r.rate!] as const)]),
    [data],
  );
  const main = data?.main ?? LEDGER_CURRENCY;
  const currencies = useMemo(() => data?.currencies ?? [LEDGER_CURRENCY], [data]);
  /** Kuru bilinen birimler: görüntülemede yalnız bunlar seçilebilir. */
  const viewable = useMemo(() => currencies.filter((c) => rates[c]), [currencies, rates]);
  const view = viewable.includes(chosen) ? chosen : rates[main] ? main : LEDGER_CURRENCY;
  const setView = useCallback((c: string) => {
    localStorage.setItem(KEY, c);
    listeners.forEach((f) => f());
  }, []);
  /** "≈ ₺42.000,00"; tutar zaten görüntüleme birimindeyse ya da kur yoksa null. */
  const approx = useCallback(
    (amount: number | string | null | undefined, currency?: string | null): string | null => {
      const n = Number(amount ?? 0);
      const from = currency || LEDGER_CURRENCY;
      if (!n || from === view) return null;
      const v = convertMoney(n, from, view, rates);
      return v === null ? null : `≈ ${formatMoney(v, view)}`;
    },
    [view, rates],
  );
  /** Bakiyelerin görüntüleme birimindeki toplamı; gerek yoksa null. */
  const approxTotal = useCallback(
    (b: Balances): string | null => {
      const list = Object.keys(b);
      if (!list.length || (list.length === 1 && list[0] === view)) return null;
      const v = totalIn(b, view, rates);
      return v === null ? null : `≈ ${formatMoney(v, view)}`;
    },
    [view, rates],
  );
  /** Bakiyenin hesap birimindeki değeri (renk, sıralama, "borcu var mı"); kuru bilinmeyen birim sayılmaz. */
  const valueOf = useCallback(
    (b: Balances): number => Object.entries(b).reduce((s, [c, v]) => s + (convertMoney(v, c, LEDGER_CURRENCY, rates) ?? 0), 0),
    [rates],
  );
  return { ready: !!data, settings: data, main, currencies, viewable, rates, view, setView, approx, approxTotal, valueOf };
}
