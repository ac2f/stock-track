import { describe, expect, it } from 'vitest';
import { marginPct } from './ProfitAnalysisPanel';
import { periodLabel } from '../processing/RecurringJobsPanel';
import { discounted, discountSummary } from '../quotes/CustomerDiscountBanner';
import { estimate, pickTier } from '../showcase/PriceCalculator';
import { tiersFromDraft } from '../settings/CustomerPricingPanel';

describe('grup 3 yardımcıları', () => {
  it('kâr marjı maliyeti bilinen ciroyla', () => {
    expect(marginPct({ revenue: 1000, unknownCostRevenue: 0, profit: 250 })).toBe(25);
    expect(marginPct({ revenue: 1000, unknownCostRevenue: 1000, profit: 0 })).toBeNull();
  });

  it('tekrar sıklığı', () => {
    expect(periodLabel({ period: 'month', every: 1 })).toBe('Her ay');
    expect(periodLabel({ period: 'week', every: 1 })).toBe('Her hafta');
    expect(periodLabel({ period: 'week', every: 2 })).toBe('2 haftada bir');
    expect(periodLabel({ period: 'month', every: 3 })).toBe('3 ayda bir');
  });

  it('müşteri indirimi', () => {
    expect(discounted(1000, 12)).toBe(880);
    expect(discounted(99.99, 10)).toBe(89.99);
    expect(
      discountSummary({
        segment: 'dealer', segmentLabel: 'Bayi', listPercent: 10, listSource: 'segment', turnover12m: 0,
        tier: { name: 'Gümüş', minTurnover: 1, discountPercent: 2 }, nextTier: null, totalPercent: 12,
      }),
    ).toBe('Bayi %10 + Gümüş %2');
  });

  it('vitrin hesaplayıcı kademesi', () => {
    const tiers = [
      { name: '10 cm altı', minMeasure: null, maxMeasure: 10, unit: 'piece', price: 15, currency: 'TRY' },
      { name: '10-30 cm', minMeasure: 10.01, maxMeasure: 30, unit: 'piece', price: 25, currency: 'TRY' },
    ];
    expect(pickTier({ measureLabel: 'Harf boyu (cm)', tiers }, 20)?.name).toBe('10-30 cm');
    expect(pickTier({ measureLabel: 'Harf boyu (cm)', tiers }, 50)).toBeNull();
    // Sınırdaki ölçü teklifteki gibi üst kademeye girer (üst sınır hariç).
    const joined = [tiers[0], { ...tiers[1], minMeasure: 10 }];
    expect(pickTier({ measureLabel: 'Harf boyu (cm)', tiers: joined }, 10)?.name).toBe('10-30 cm');
    expect(pickTier({ measureLabel: null, tiers }, null)?.name).toBe('10 cm altı');
    expect(estimate(tiers[1], 12)).toBe(300);
    expect(estimate(tiers[1], 0)).toBeNull();
  });

  it('kademe taslağı', () => {
    expect(tiersFromDraft([{ name: 'A', minTurnover: '100', discountPercent: '2' }, { name: '', minTurnover: '1', discountPercent: '1' }])).toEqual([
      { name: 'A', minTurnover: 100, discountPercent: 2 },
    ]);
  });
});
