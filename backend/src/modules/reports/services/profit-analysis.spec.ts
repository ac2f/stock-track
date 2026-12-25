import { ShopContext } from '../../../common/shop/shop-context';
import { ProfitAnalysisService, saleMeasure } from './profit-analysis.service';

describe('kâr analizi ölçü', () => {
  it('tabakada m² × adet, diğerlerinde miktar', () => {
    expect(saleMeasure('area', 2, 1000, 500)).toBeCloseTo(1);
    expect(saleMeasure('area', 1, null, null)).toBe(0);
    expect(saleMeasure('length', 3.5, null, null)).toBe(3.5);
    expect(saleMeasure('piece', 4, 10, 10)).toBe(4);
  });
});

describe('makine kazancı', () => {
  const sale = (over: Record<string, unknown>) => ({
    plate_id: 'p1',
    stock_source: 'business',
    line_total: '500.00',
    owner_amount: '0',
    quantity: '1',
    width_mm: '1000',
    height_mm: '1000',
    unit: 'area',
    rate: '1',
    machine_id: null,
    quote_id: null,
    ...over,
  });
  const run = (sales: unknown[], jobs: unknown[]) => {
    const query = jest.fn((sql: string) =>
      Promise.resolve(
        sql.includes('FROM sale_items')
          ? sales
          : sql.includes('FROM processing_jobs')
            ? jobs
            : [
                { id: 'm1', name: 'Lazer', deleted: false },
                { id: 'm2', name: 'CNC', deleted: true },
              ],
      ),
    );
    const svc = new ProfitAnalysisService({ query } as never, {
      forPlates: jest.fn(() => Promise.resolve({ p1: { unitCost: 200 } })),
    } as never);
    return ShopContext.forShop('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', () =>
      svc.machineEarnings(new Date('2026-12-01'), new Date('2027-01-01')),
    );
  };

  it('iş ve satış geliri makineye toplanır, maliyet düşülür, bağsızlar ayrı satırdadır', async () => {
    const r = await run(
      [
        sale({ machine_id: 'm1', quote_id: 'q1' }),
        sale({ machine_id: 'm1', quote_id: 'q2', plate_id: 'x', line_total: '80' }),
        sale({ line_total: '50', stock_source: 'consignment_tracked', owner_amount: '40' }),
      ],
      [
        { v: '1200', machine_id: 'm1', quote_id: 'q1' },
        { v: '2500', machine_id: 'm2', quote_id: 'q3' },
        { v: '100', machine_id: null, quote_id: null },
      ],
    );
    expect(r.machines).toEqual([
      { machineId: 'm2', name: 'CNC (silinmiş)', quotes: 1, processing: 2500, sales: 0, materialCost: 0, unknownCostRevenue: 0, earning: 2500 },
      { machineId: 'm1', name: 'Lazer', quotes: 2, processing: 1200, sales: 580, materialCost: 200, unknownCostRevenue: 80, earning: 1500 },
    ]);
    expect(r.unassigned).toMatchObject({ machineId: null, name: 'Makinesiz', quotes: 0, processing: 100, sales: 50, materialCost: 40, earning: 110 });
    expect(r.totals).toEqual({ quotes: 3, processing: 3800, sales: 630, materialCost: 240, unknownCostRevenue: 80, earning: 4110 });
  });

  it('kayıt yoksa boş döner', async () => {
    const r = await run([], []);
    expect(r).toMatchObject({ machines: [], unassigned: null, totals: { earning: 0, quotes: 0 } });
  });
});
