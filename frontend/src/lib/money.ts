import { formatMoney } from './format';

/** Seçilebilen para birimleri (sunucudakiyle aynı sıra). */
export const CURRENCIES = ['TRY', 'USD', 'EUR', 'GBP'] as const;
/** Sunucunun hesap birimi: kurlar ve `currentBalance` bu birimdedir. */
export const LEDGER_CURRENCY = 'TRY';

const SYMBOLS: Record<string, string> = { TRY: '₺', USD: '$', EUR: '€', GBP: '£' };
const NAMES: Record<string, string> = { TRY: 'Türk lirası', USD: 'Dolar', EUR: 'Avro', GBP: 'Sterlin' };
export const currencySymbol = (c?: string | null): string => SYMBOLS[c || LEDGER_CURRENCY] ?? c ?? '';
export const currencyName = (c: string): string => NAMES[c] ?? c;

/** Birim → bakiye (artı borç, eksi alacak); sıfır olan birim yazılmaz. */
export type Balances = Record<string, number>;
/** 1 birim = kaç TRY. */
export type Rates = Record<string, number>;
export interface BalanceTotal {
  amount: number;
  currency: string;
  rates: Record<string, number>;
}

export const round2 = (n: number): number => Math.round((n + Number.EPSILON * Math.sign(n)) * 100) / 100;

export function sortCurrencies(list: string[]): string[] {
  const at = (c: string) => {
    const i = (CURRENCIES as readonly string[]).indexOf(c);
    return i < 0 ? 99 : i;
  };
  return [...list].sort((a, b) => at(a) - at(b) || a.localeCompare(b));
}

interface Holder {
  currentBalance: number | string;
  otherBalances?: Record<string, number | string> | null;
}

/** Müşterinin bütün birimlerdeki bakiyeleri. */
export function balancesOf(c: Holder): Balances {
  const out: Balances = {};
  for (const [cur, v] of [[LEDGER_CURRENCY, c.currentBalance] as const, ...Object.entries(c.otherBalances ?? {})]) {
    const n = round2(Number(v) || 0);
    if (n) out[cur] = n;
  }
  return out;
}

/** TRY dışındaki bakiyeler (sunucuya "gördüğüm buydu" diye gönderilir). */
export const otherOf = (b: Balances): Balances => Object.fromEntries(Object.entries(b).filter(([c]) => c !== LEDGER_CURRENCY));

/** Borç varsa 1, yalnız alacak varsa -1, hesap kapalıysa 0 (kur gerektirmez; müşteri sayfalarında renk için). */
export const debtSign = (b: Balances): number => (Object.values(b).some((v) => v > 0) ? 1 : Object.keys(b).length ? -1 : 0);

/** "≈ ₺47.000,00 (1 $ = ₺42,00)" */
export const totalText = (t: BalanceTotal): string =>
  `≈ ${formatMoney(t.amount, t.currency)} (${sortCurrencies(Object.keys(t.rates))
    .map((c) => (t.rates[c] >= 1 ? `1 ${currencySymbol(c)} = ${formatMoney(t.rates[c], t.currency)}` : `1 ${currencySymbol(t.currency)} = ${formatMoney(1 / t.rates[c], c)}`))
    .join(', ')})`;

export const isForeign = (b: Balances): boolean => Object.keys(b).some((c) => c !== LEDGER_CURRENCY);

/** "₺5.000,00 + $1.000,00"; hepsi sıfırsa `zero` biriminde 0. */
export function balancesText(b: Balances, zero = LEDGER_CURRENCY): string {
  const list = sortCurrencies(Object.keys(b));
  return list.length ? list.map((c) => formatMoney(b[c], c)).join(' + ').replace(/\+ -/g, '- ') : formatMoney(0, zero);
}

export function addTo(b: Balances, currency: string, amount: number): Balances {
  const next = { ...b };
  const v = round2((next[currency] ?? 0) + amount);
  if (v) next[currency] = v;
  else delete next[currency];
  return next;
}

/** Tutarı başka birime çevirir; kur bilinmiyorsa null. */
export function convertMoney(amount: number, from: string, to: string, rates: Rates): number | null {
  if (from === to) return amount;
  const a = rates[from];
  const b = rates[to];
  return a && b ? round2((amount * a) / b) : null;
}

/** Bütün birimlerin tek birimdeki toplamı; birinin kuru bilinmiyorsa null. */
export function totalIn(b: Balances, to: string, rates: Rates): number | null {
  let sum = 0;
  for (const [c, v] of Object.entries(b)) {
    const x = convertMoney(v, c, to, rates);
    if (x === null) return null;
    sum += x;
  }
  return round2(sum);
}

/** Tahsilatın bir birimdeki borca düşen parçası (bkz. sunucu common/money/allocate.ts). */
export interface Allocation {
  currency: string;
  /** Borçtan düşen (borcun biriminde). */
  amount: number;
  /** Bunun için ayrılan para (tahsilatın biriminde). */
  paid: number;
  /** 1 borç birimi = kaç tahsilat birimi. */
  rate: number;
}
export type AllocationRequest = Pick<Allocation, 'currency' | 'paid' | 'rate'>;

const snap = (amount: number, debt: number, rate: number): number =>
  debt > 0 && Math.abs(amount - debt) <= Math.max(0.005, 0.0051 / rate) + 1e-9 ? debt : amount;

/** Sunucudaki dağıtım kuralının aynısı: önce aynı birimdeki borç, artanla öbür birimler; artan para alacak kalır. */
export function allocate(credit: number, currency: string, debts: Balances, rateOf: (cur: string) => number, wanted?: AllocationRequest[] | null): Allocation[] {
  if (wanted?.length) {
    return wanted
      .filter((w) => w.paid > 0)
      .map((w) => {
        const rate = w.currency === currency ? 1 : w.rate;
        return { currency: w.currency, paid: w.paid, rate, amount: rate === 1 ? w.paid : snap(round2(w.paid / rate), debts[w.currency] ?? 0, rate) };
      });
  }
  const out: Allocation[] = [];
  let rest = round2(credit);
  const owed = Object.keys(debts).filter((c) => debts[c] > 0);
  for (const cur of [...owed.filter((c) => c === currency), ...sortCurrencies(owed.filter((c) => c !== currency))]) {
    if (!(rest > 0)) break;
    const rate = cur === currency ? 1 : rateOf(cur);
    // Kuru bilinmeyen borca para ayrılamaz.
    if (!(rate > 0)) continue;
    const need = round2(debts[cur] * rate);
    if (rest >= need) {
      out.push({ currency: cur, paid: need, amount: debts[cur], rate });
      rest = round2(rest - need);
    } else {
      out.push({ currency: cur, paid: rest, amount: cur === currency ? rest : snap(round2(rest / rate), debts[cur], rate), rate });
      rest = 0;
    }
  }
  if (rest > 0) {
    const same = out.find((a) => a.currency === currency);
    if (same) {
      same.paid = round2(same.paid + rest);
      same.amount = round2(same.amount + rest);
    } else out.push({ currency, paid: rest, amount: rest, rate: 1 });
  }
  return out;
}
