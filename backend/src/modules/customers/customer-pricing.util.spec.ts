import { normalizeSegmentDiscounts, normalizeTiers, pricingProfile } from './customer-pricing.util';

const settings = {
  segmentDiscounts: { dealer: 10, wholesale: 5 },
  loyaltyTiers: [
    { name: 'Altın', minTurnover: 100000, discountPercent: 5 },
    { name: 'Gümüş', minTurnover: 25000, discountPercent: 2 },
  ],
};

describe('müşteri fiyat profili', () => {
  it('grup + sadakat kademesi toplanır, sonraki kademe kalan ciroyla', () => {
    const p = pricingProfile({ segment: 'dealer', settings, turnover12m: 30000 });
    expect(p.listPercent).toBe(10);
    expect(p.listSource).toBe('segment');
    expect(p.tier?.name).toBe('Gümüş');
    expect(p.nextTier).toEqual(expect.objectContaining({ name: 'Altın', remaining: 70000 }));
    expect(p.totalPercent).toBe(12);
  });

  it('özel % grubun yerine geçer; geçersiz grup yok sayılır', () => {
    const p = pricingProfile({ segment: 'xx', customPercent: 7, settings, turnover12m: 0 });
    expect(p.segment).toBeNull();
    expect(p.listPercent).toBe(7);
    expect(p.listSource).toBe('custom');
    expect(p.tier).toBeNull();
    expect(p.totalPercent).toBe(7);
  });

  it('toplam en çok %60', () => {
    const p = pricingProfile({ customPercent: 58, settings, turnover12m: 200000 });
    expect(p.totalPercent).toBe(60);
  });

  it('ayar temizleme', () => {
    expect(normalizeTiers([{ name: ' ', minTurnover: 1, discountPercent: 1 }, { name: 'A', minTurnover: 5, discountPercent: 2 }])).toEqual([
      { name: 'A', minTurnover: 5, discountPercent: 2 },
    ]);
    expect(normalizeSegmentDiscounts({ dealer: '12', foo: 3, retail: -1 })).toEqual({ dealer: 12 });
  });
});
