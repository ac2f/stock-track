import { roundMoney } from '../../common/utils/area.util';

/** Borç yazılmış alım: tedarikçiye ödenecek tutar ve vadesi. */
export interface SupplierDebt {
  currency: string;
  amount: number;
  dueDate: string | null;
}

export interface SupplierBalance {
  currency: string;
  /** Kalan borç; eksi ise tedarikçiye fazla ödenmiştir. */
  balance: number;
  /** Ödenmemiş en yakın vade ve o gün ödenecek tutar (vadesi olmayan borçta boş). */
  nextDue: { date: string; amount: number } | null;
}

/**
 * Tedarikçinin para birimi başına borcu. Döviz çevrilmez: kur değişince kalan tutar yanlış görünürdü. Ödemeler vadesi
 * en eski borçtan düşülür, vadesi yazılmamış borç en sona kalır.
 */
export function supplierBalances(debts: SupplierDebt[], payments: { currency: string; amount: number }[]): SupplierBalance[] {
  const currencies = [...new Set([...debts, ...payments].map((x) => x.currency))].sort((a, b) => (a === 'TRY' ? -1 : b === 'TRY' ? 1 : a.localeCompare(b)));
  return currencies.map((currency) => {
    const mine = debts.filter((d) => d.currency === currency);
    const paid = payments.filter((p) => p.currency === currency).reduce((s, p) => s + p.amount, 0);
    let left = roundMoney(paid);
    let nextDue: SupplierBalance['nextDue'] = null;
    for (const d of [...mine].sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'))) {
      const open = roundMoney(d.amount - Math.min(left, d.amount));
      left = roundMoney(left - Math.min(left, d.amount));
      if (!d.dueDate || open <= 0) continue;
      if (!nextDue) nextDue = { date: d.dueDate, amount: open };
      else if (nextDue.date === d.dueDate) nextDue.amount = roundMoney(nextDue.amount + open);
    }
    return { currency, balance: roundMoney(mine.reduce((s, d) => s + d.amount, 0) - paid), nextDue };
  });
}
