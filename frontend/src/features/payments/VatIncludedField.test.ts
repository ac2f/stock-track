import { describe, expect, it } from 'vitest';
import { priceWithVat } from '../../lib/vatCalc';
import { ledgerAmountOf } from './VatIncludedField';

describe("KDV'li tahsilat", () => {
  it('1200 KDV dahil %20 → bakiyeden 1000 düşer', () => {
    expect(ledgerAmountOf(1200, 20)).toBe(1000);
  });
  it('seçenek kapalıysa ya da oran 0 ise tamamı düşer', () => {
    expect(ledgerAmountOf(1200, undefined)).toBe(1200);
    expect(ledgerAmountOf(1200, 0)).toBe(1200);
  });
  it('"borcun tamamı" KDV eklenip geri çıkarılınca borcu tam kapatır', () => {
    for (const debt of [2000, 1000.01, 333.33, 0.01, 98765.43]) {
      for (const rate of [1, 10, 20, 18.5]) expect(ledgerAmountOf(priceWithVat(debt, rate), rate)).toBe(debt);
    }
  });
});
