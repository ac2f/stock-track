import { roundMoney } from '../../common/utils/area.util';

/** Borç yazılmış alım: tedarikçiye ödenecek tutar ve vadesi. */
export interface SupplierDebt {
  currency: string;
  amount: number;
  dueDate: string | null;
  /** Açılış borcu: en eski borçtur, ödeme önce ondan düşer. */
  opening?: boolean;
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
 * en eski borçtan (varsa önce açılış borcundan) düşülür, vadesi yazılmamış borç en sona kalır.
 */
export function supplierBalances(debts: SupplierDebt[], payments: { currency: string; amount: number }[]): SupplierBalance[] {
  const currencies = [...new Set([...debts, ...payments].map((x) => x.currency))].sort((a, b) => (a === 'TRY' ? -1 : b === 'TRY' ? 1 : a.localeCompare(b)));
  return currencies.map((currency) => {
    const mine = debts.filter((d) => d.currency === currency);
    const paid = payments.filter((p) => p.currency === currency).reduce((s, p) => s + p.amount, 0);
    let left = roundMoney(paid);
    let nextDue: SupplierBalance['nextDue'] = null;
    const order = (d: SupplierDebt) => (d.opening ? '' : d.dueDate ?? '9999');
    for (const d of [...mine].sort((a, b) => order(a).localeCompare(order(b)))) {
      const open = roundMoney(d.amount - Math.min(left, d.amount));
      left = roundMoney(left - Math.min(left, d.amount));
      if (!d.dueDate || open <= 0) continue;
      if (!nextDue) nextDue = { date: d.dueDate, amount: open };
      else if (nextDue.date === d.dueDate) nextDue.amount = roundMoney(nextDue.amount + open);
    }
    return { currency, balance: roundMoney(mine.reduce((s, d) => s + d.amount, 0) - paid), nextDue };
  });
}

export interface StatementRow {
  id: string;
  kind: 'opening' | 'purchase' | 'payment';
  /** YYYY-AA-GG (Türkiye günü). */
  day: string;
  currency: string;
  amount: number;
  /** Alım borç yazıldı mı; yazılmayan alım listede görünür, kalanı değiştirmez. */
  onCredit?: boolean;
  dueDate?: string | null;
  note: string | null;
  createdAt: Date;
}

const RANK = { opening: 0, purchase: 1, payment: 2 };

/** Ekstre: her satıra o günkü kalan borç (kendi para biriminde) yazılır, en yeni satır üstte döner. */
export function withRunningBalance(rows: StatementRow[]): (StatementRow & { balance: number })[] {
  const left = new Map<string, number>();
  return [...rows]
    .sort((a, b) => a.day.localeCompare(b.day) || RANK[a.kind] - RANK[b.kind] || a.createdAt.getTime() - b.createdAt.getTime())
    .map((r) => {
      const change = r.kind === 'payment' ? -r.amount : r.kind === 'opening' || r.onCredit ? r.amount : 0;
      const balance = roundMoney((left.get(r.currency) ?? 0) + change);
      left.set(r.currency, balance);
      return { ...r, balance };
    })
    .reverse();
}
