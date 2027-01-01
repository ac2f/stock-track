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

type MoneyText = (amount: number, currency: string) => string;

/** Basılan belgelerdeki biçim ("1.000,00 USD"): belge yazı tipinde ₺ harfi yok. */
export const docMoney: MoneyText = (v, c) => `${v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${c}`;

/** "₺5.000,00 + $1.000,00"; hepsi sıfırsa `zero` biriminde 0. */
export function balancesText(b: Balances, zero: string = LEDGER_CURRENCY, text: MoneyText = moneyText): string {
  const parts = sortCurrencies(Object.keys(b)).map((c) => text(b[c], c));
  return parts.length ? parts.join(' + ').replace(/\+ -/g, '- ') : text(0, zero);
}

/** Birimler hep aynı sırada: TRY, USD, EUR, GBP, diğerleri. */
export function sortCurrencies(list: string[]): string[] {
  const at = (c: string) => {
    const i = (CURRENCIES as readonly string[]).indexOf(c);
    return i < 0 ? 99 : i;
  };
  return [...list].sort((a, b) => at(a) - at(b) || a.localeCompare(b));
}

/** Bakiyeye tutar ekler (yeni nesne döner); sıfırlanan birim silinir. */
export function addBalance(b: Balances, currency: string, amount: number): Balances {
  const next = { ...b };
  const v = roundMoney((next[currency] ?? 0) + amount);
  if (v === 0) delete next[currency];
  else next[currency] = v;
  return next;
}

/** Hesap birimi dışında birim var mı: yoksa belgeler eskisi gibi sembolsüz yazılır. */
export const hasForeign = (list: Iterable<string>): boolean => [...list].some((c) => c !== LEDGER_CURRENCY);

/** Birden çok birimin tek birimdeki toplamı ve kullanılan kurlar (1 birim = kaç `currency`). */
export interface BalanceTotal {
  amount: number;
  currency: string;
  rates: Record<string, number>;
}

/** Kullanılan kurlar: "1 $ = ₺42,00, 1 € = ₺50,00" */
export function ratesText(t: BalanceTotal, text: MoneyText = moneyText): string {
  const sign = text === docMoney ? (c: string) => c : currencySymbol;
  return sortCurrencies(Object.keys(t.rates)).map((c) =>
    // 1 ₺ = $0,02 okunmaz; küçük kur ters yazılır: 1 $ = ₺42,00.
    t.rates[c] >= 1 ? `1 ${sign(c)} = ${text(t.rates[c], t.currency)}` : `1 ${sign(t.currency)} = ${text(1 / t.rates[c], c)}`,
  ).join(', ');
}

/** "≈ ₺47.000,00 (1 $ = ₺42,00)" */
export const totalText = (t: BalanceTotal): string => `≈ ${moneyText(t.amount, t.currency)} (${ratesText(t)})`;

/** Belgelerin toplam satırı: ["Karşılığı (1 USD = 42,00 TRY)", "≈ 47.000,00 TRY"] */
export const totalRow = (t: BalanceTotal, label = 'Karşılığı'): [string, string] => [`${label} (${ratesText(t, docMoney)})`, `≈ ${docMoney(t.amount, t.currency)}`];

/** Müşterinin bütün birimlerdeki bakiyesinin hesap birimindeki değeri (SQL); `rates`: 1 birim = kaç hesap birimi. */
export function balanceValueSql(alias: string, rates: Record<string, number>): string {
  const parts = Object.entries(rates)
    .filter(([c, r]) => c !== LEDGER_CURRENCY && /^[A-Z]{3}$/.test(c) && Number.isFinite(r) && r > 0)
    .map(([c, r]) => ` + COALESCE((${alias}.other_balances ->> '${c}')::numeric, 0) * ${r}`);
  return `(${alias}.current_balance${parts.join('')})`;
}

/** Kaydın hesap birimindeki değeri (SQL): birim sütununa göre kurla çarpan. */
export function rateSql(currencyColumn: string, rates: Record<string, number>): string {
  const parts = Object.entries(rates)
    .filter(([c, r]) => c !== LEDGER_CURRENCY && /^[A-Z]{3}$/.test(c) && Number.isFinite(r) && r > 0)
    .map(([c, r]) => `WHEN '${c}' THEN ${r}`);
  return parts.length ? `(CASE ${currencyColumn} ${parts.join(' ')} ELSE 1 END)` : '1';
}
