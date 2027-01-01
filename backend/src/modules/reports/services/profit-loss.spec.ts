import { ShopContext } from '../../../common/shop/shop-context';
import { FinancialReportsService } from './financial-reports.service';
import { ProfitAnalysisService } from './profit-analysis.service';

const SHOP = '0f8fad5b-d9cb-469f-a165-70867728950e';

/** Kâr-zarar (Excel, yazdırma, Telegram) ekrandaki kâr analiziyle aynı sayıları verir. */
describe('FinancialReportsService.profitLoss', () => {
  function build(alimlar = [{ cur: 'TRY', day: '2026-08-05', v: '600.00' }]) {
    const analyze = jest.fn(async (_from: Date, _to: Date) => ({
      totals: { salesRevenue: 200, processingRevenue: 500, materialCost: 120, unknownCostRevenue: 30, expenses: 40, discounts: 15, netProfit: 495 },
    }));
    const qb: Record<string, unknown> = { getRawMany: async () => alimlar };
    for (const m of ['select', 'addSelect', 'where', 'andWhere', 'groupBy', 'addGroupBy']) qb[m] = () => qb;
    // Dolar 1 Ağustos'tan beri 40; avronun yalnız son kuru var; sterlinin hiç yok.
    const convert = async (amount: number, cur: string, _to: string, at?: Date) => {
      if (cur === 'TRY') return { amount };
      if (cur === 'USD' && (!at || at >= new Date('2026-08-01'))) return { amount: amount * 40 };
      if (cur === 'EUR' && !at) return { amount: amount * 50 };
      throw new Error('kur yok');
    };
    const service = new FinancialReportsService(
      {} as never, {} as never, { createQueryBuilder: () => qb } as never, { analyze } as never, { convert } as never,
    );
    return { service, analyze };
  }

  it('satış kârından malzeme maliyeti, netten giderler düşülür; alışlar yalnız bilgidir', async () => {
    const { service } = build();
    const pl = await service.profitLoss(new Date('2026-08-01'), new Date('2026-09-01'));
    expect(pl).toMatchObject({
      processingRevenue: 500,
      salesTurnover: 200,
      materialCost: 120,
      unknownCostRevenue: 30,
      salesMargin: 50,
      purchaseCost: 600,
      income: 550,
      expense: 40,
      discounts: 15,
      net: 495,
    });
  });

  it('dövizli alım gününün kuruyla çevrilir; kuru olmayan toplama katılmaz, ayrıca yazılır', async () => {
    const { service } = build([
      { cur: 'TRY', day: '2026-08-05', v: '750.00' },
      { cur: 'USD', day: '2026-08-05', v: '100.00' },
      { cur: 'EUR', day: '2026-08-06', v: '10.00' },
      { cur: 'GBP', day: '2026-08-06', v: '7.00' },
      { cur: 'GBP', day: '2026-08-07', v: '3.00' },
    ]);
    const pl = await service.profitLoss(new Date('2026-08-01'), new Date('2026-09-01'));
    expect(pl.purchaseCost).toBe(750 + 4000 + 500);
    expect(pl.purchaseCostOther).toEqual([{ currency: 'GBP', amount: 10 }]);
  });

  it('bitiş verilmezse bugünün sonuna kadar, başlangıç verilmezse baştan beri', async () => {
    const { service, analyze } = build();
    await service.profitLoss();
    const [from, to] = analyze.mock.calls[0];
    expect(from.getTime()).toBe(0);
    expect(to.getTime()).toBeGreaterThan(Date.now());
    expect(to.getTime()).toBeLessThanOrEqual(Date.now() + 86_400_000);
  });
});

describe('kâr analizi — indirimler', () => {
  it('cariye yapılan indirim net kârdan ve müşterinin kârından düşer; ciro değişmez', async () => {
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('FROM processing_jobs')) return [{ v: '1000', cid: 'c1', cname: 'Ali', cat: null, svc: 'Kesim' }];
      if (sql.includes('customer_ledger_entries')) return [{ cid: 'c1', cname: 'Ali', v: '47.60' }];
      return sql.includes('FROM expenses') ? [{ v: '100' }] : [];
    });
    const svc = new ProfitAnalysisService({ query } as never, { forPlates: async () => ({}) } as never);
    const r = await ShopContext.forShop(SHOP, () => svc.analyze(new Date('2026-10-01'), new Date('2026-11-01')));
    expect(r.totals).toMatchObject({ revenue: 1000, grossProfit: 1000, discounts: 47.6, netProfit: 852.4 });
    expect(r.byCustomer).toEqual([expect.objectContaining({ key: 'c1', revenue: 1000, discount: 47.6, profit: 952.4 })]);
  });
});

describe('kâr analizi — gider günleri', () => {
  it('gider sınırı Türkiye gününe göre sorulur (sunucu UTC olsa da)', async () => {
    const query = jest.fn(async (sql: string, _params: unknown[]) => (sql.includes('FROM expenses') ? [{ v: '0' }] : []));
    const svc = new ProfitAnalysisService({ query } as never, { forPlates: async () => ({}) } as never);
    await ShopContext.forShop(SHOP, () =>
      svc.analyze(new Date('2026-10-01T00:00:00+03:00'), new Date('2026-11-01T00:00:00+03:00')),
    );
    const call = query.mock.calls.find((c) => c[0].includes('FROM expenses'))!;
    expect(call[1]).toEqual([SHOP, '2026-10-01', '2026-11-01']);
  });
});
