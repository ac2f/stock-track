import { roundMoney } from '../utils/area.util';
import { Balances, sortCurrencies } from './currency';

/** Tahsilatın bir birimdeki borca düşen parçası. */
export interface Allocation {
  /** Borcun birimi. */
  currency: string;
  /** Borçtan düşen tutar (borcun biriminde). */
  amount: number;
  /** Bunun için alınan para (tahsilatın biriminde). */
  paid: number;
  /** 1 borç birimi = kaç tahsilat birimi (aynı birimde 1). */
  rate: number;
}

export interface AllocationRequest {
  currency: string;
  paid: number;
  rate?: number;
}

/** En küçük para parçasından (0,01) doğan yuvarlama: borca bu kadar yakınsa borç tam kapanmış sayılır. */
const snap = (amount: number, debt: number, rate: number): number =>
  debt > 0 && Math.abs(amount - debt) <= Math.max(0.005, 0.0051 / rate) + 1e-9 ? debt : amount;

/**
 * Parayı borçlara dağıtır. Kural: önce aynı birimdeki borç, artanla öbür birimlerdeki borçlar (TRY, USD, EUR …);
 * hiçbir borca düşmeyen para kendi biriminde alacak kalır. `wanted` verilirse dağılım odur (ekranda değiştirilmiş).
 * `debts` artı olan birimler borçtur; sahibe ödemede işareti çevrilmiş bakiye verilir.
 */
export function allocate(
  credit: number,
  currency: string,
  debts: Balances,
  rateOf: (debtCurrency: string) => number,
  wanted?: AllocationRequest[] | null,
): Allocation[] {
  const out: Allocation[] = [];
  const add = (cur: string, paid: number, amount: number, rate: number) => {
    if (!(paid > 0) && !(amount > 0)) return;
    const same = out.find((a) => a.currency === cur);
    if (same) {
      same.paid = roundMoney(same.paid + paid);
      same.amount = roundMoney(same.amount + amount);
    } else out.push({ currency: cur, paid: roundMoney(paid), amount: roundMoney(amount), rate });
  };

  if (wanted?.length) {
    for (const w of wanted) {
      const rate = w.currency === currency ? 1 : w.rate ?? rateOf(w.currency);
      add(w.currency, w.paid, w.currency === currency ? w.paid : snap(roundMoney(w.paid / rate), debts[w.currency] ?? 0, rate), rate);
    }
    return out;
  }

  let rest = roundMoney(credit);
  const owed = Object.keys(debts).filter((c) => debts[c] > 0);
  const order = [...owed.filter((c) => c === currency), ...sortCurrencies(owed.filter((c) => c !== currency))];
  for (const cur of order) {
    if (!(rest > 0)) break;
    const rate = cur === currency ? 1 : rateOf(cur);
    const need = roundMoney(debts[cur] * rate);
    if (rest >= need) {
      add(cur, need, debts[cur], rate);
      rest = roundMoney(rest - need);
    } else {
      add(cur, rest, cur === currency ? rest : snap(roundMoney(rest / rate), debts[cur], rate), rate);
      rest = 0;
    }
  }
  if (rest > 0) add(currency, rest, rest, 1);
  return out;
}
