import { describe, expect, it } from 'vitest';
// ?raw: dosya test çalışırken okunur; Docker'daki üretim derlemesi (yalnızca frontend/) onu aramaz.
import casesRaw from '../../../shared/fiscal/vat-cases.json?raw';
import { computeVatDocument, priceWithVat, priceWithoutVat, type VatMode } from './vatCalc';

type Case = {
  name: string;
  mode: VatMode;
  discount: number;
  lines: { amount: number; vatRate?: number; withholdingTenths?: number; discountable?: boolean }[];
  expect: Record<string, unknown> & { lines: { discount: number; net: number; vat: number; withholding: number }[] };
};

// Sunucudaki çekirdekle AYNI ortak örnekler (shared/fiscal/vat-cases.json): ön yüz ve sunucu aynı sonucu verir.
describe('KDV hesabı (ön yüz)', () => {
  it.each((JSON.parse(casesRaw) as { cases: Case[] }).cases)('$name', (c) => {
    const r = computeVatDocument(c.mode, c.lines, c.discount);
    for (const k of ['subtotal', 'discount', 'netTotal', 'vatTotal', 'withholdingTotal', 'grandTotal', 'payableTotal'] as const) {
      expect(r[k]).toBe(c.expect[k]);
    }
    c.expect.lines.forEach((l, i) => {
      expect(r.lines[i].discount).toBe(l.discount);
      expect(r.lines[i].net).toBe(l.net);
      expect(r.lines[i].vat).toBe(l.vat);
      expect(r.lines[i].withholding).toBe(l.withholding);
    });
  });

  it('KDV hariç ↔ dahil fiyat dönüşümü', () => {
    expect(priceWithVat(100, 20)).toBe(120);
    expect(priceWithoutVat(100, 20)).toBe(83.33);
  });
});
