import { roundMoney } from '../utils/area.util';

/** Seçilebilen para birimleri. */
export const CURRENCIES = ['TRY', 'USD', 'EUR', 'GBP'] as const;
export type CurrencyCode = (typeof CURRENCIES)[number];

/**
 * Sunucunun hesap birimi (varsayılan TRY). Kurlar "1 X = kaç TRY" olarak buna göre tutulur; `base_*` sütunları ve
 * `customers.current_balance` bu birimdedir. İşletmenin ANA PARA BİRİMİ bundan ayrı bir görüntüleme tercihidir
 * (app_settings.main_currency): değişince hiçbir kayıt yeniden yazılmaz.
 */
export const LEDGER_CURRENCY = (process.env.EXCHANGE_RATE_BASE || process.env.DEFAULT_CURRENCY || 'TRY').toUpperCase();

/** Birim → bakiye (artı: borç, eksi: alacak). Sıfır olan birim yazılmaz. */
export type Balances = Record<string, number>;

interface BalanceHolder {
  currentBalance: number | string;
  otherBalances?: Record<string, number | string> | null;
}

/** Müşterinin bütün birimlerdeki bakiyeleri (sıfırlar yok). */
export function balancesOf(c: BalanceHolder): Balances {
  const out: Balances = {};
  const put = (cur: string, v: unknown) => {
    const n = roundMoney(Number(v ?? 0));
    if (n !== 0) out[cur] = n;
  };
  put(LEDGER_CURRENCY, c.currentBalance);
  for (const [cur, v] of Object.entries(c.otherBalances ?? {})) put(cur, v);
  return out;
}

/** Tek birimin bakiyesini müşteri kaydına yazar. */
export function setBalance(c: BalanceHolder, currency: string, value: number): void {
  const v = roundMoney(value);
  if (currency === LEDGER_CURRENCY) {
    c.currentBalance = v;
    return;
  }
  const next = { ...(c.otherBalances ?? {}) };
  if (v === 0) delete next[currency];
  else next[currency] = v;
  c.otherBalances = next;
}

/** Kayıt birimini düzeltir; boşsa hesap birimi. */
export const currencyOf = (c?: string | null): string => (c || LEDGER_CURRENCY).toUpperCase();

const SYMBOLS: Record<string, string> = { TRY: '₺', USD: '$', EUR: '€', GBP: '£' };
export const currencySymbol = (c: string): string => SYMBOLS[c] ?? c;

/** "₺1.250,00" · "$1.250,00" */
export function moneyText(amount: number | string | null | undefined, currency: string = LEDGER_CURRENCY): string {
  const n = Number(amount ?? 0) || 0;
  const s = Math.abs(n).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${n < 0 ? '-' : ''}${SYMBOLS[currency] ?? `${currency} `}${s}`;
}

/** "₺5.000,00 + $1.000,00"; hepsi sıfırsa `zero` biriminde 0. */
export function balancesText(b: Balances, zero: string = LEDGER_CURRENCY): string {
  const parts = sortCurrencies(Object.keys(b)).map((c) => moneyText(b[c], c));
  return parts.length ? parts.join(' + ').replace(/\+ -/g, '- ') : moneyText(0, zero);
}

/** Birimler hep aynı sırada: TRY, USD, EUR, GBP, diğerleri. */
export function sortCurrencies(list: string[]): string[] {
  const at = (c: string) => {
    const i = (CURRENCIES as readonly string[]).indexOf(c);
    return i < 0 ? 99 : i;
  };
  return [...list].sort((a, b) => at(a) - at(b) || a.localeCompare(b));
}
