import { describe, expect, it } from 'vitest';
import { catalogIn, cutPricingIn, quoteMoney, roundPrice } from './quoteMoney';

const usd = quoteMoney('USD', 42);

describe('teklifin para birimi', () => {
  it('₺ fiyatları teklifin birimine çevirir; 1 altı dört haneli', () => {
    expect(usd.fromBase(4200)).toBe(100);
    expect(usd.fromBase(10)).toBe(0.2381);
    expect(roundPrice(12.3456)).toBe(12.35);
    expect(usd.toBase(100)).toBe(4200);
  });
  it('₺ teklifte hiçbir şey değişmez', () => {
    const t = quoteMoney('TRY', null);
    expect([t.rate, t.fromBase(12.345), t.toBase(5)]).toEqual([1, 12.345, 5]);
  });
  it('kur yokken öneri 0 değil boş sayılabilsin diye kur null kalır', () => {
    expect(quoteMoney('EUR', null).rate).toBeNull();
  });
  it('katalog ve ücretler çevrilir; yüzde indirim ve asgariler aynı kalır', () => {
    const c = { groups: [{ types: [{ tiers: [{ price: 84, currency: 'TRY' }] }] }], bundles: [{ discountKind: 'fixed', discountValue: 420 }, { discountKind: 'percent', discountValue: 10 }] } as never;
    const out = catalogIn(c, usd)!;
    expect(out.groups[0].types[0].tiers[0]).toMatchObject({ price: 2, currency: 'USD' });
    expect(out.bundles.map((b) => b.discountValue)).toEqual([10, 10]);
    expect(cutPricingIn({ hourlyRate: 420, areaRate: 0, meterRate: 42, pieceRate: 84, minMinutes: 30, minArea: 1 } as never, usd)).toMatchObject({ hourlyRate: 10, areaRate: 0, meterRate: 1, pieceRate: 2, minMinutes: 30, minArea: 1 });
  });
});
