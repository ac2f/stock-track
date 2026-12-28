import { ShopContext } from '../../../common/shop/shop-context';
import { PlateCostService } from './plate-cost.service';

const SHOP = '11111111-1111-4111-8111-111111111111';
const plate = (id: string, x = {}) => ({ id, templateId: 't', measurementType: 'area', widthMm: 2000, heightMm: 1000, thicknessMm: 3, ...x });
const row = (key: string, price: number, x = {}) => ({
  key, unit_price: String(price), currency: 'TRY', purchase_date: new Date('2026-12-01'), supplier: 'T',
  width_mm: '2000', height_mm: '1000', sheet_width_mm: '2000', sheet_height_mm: '1000',
  item_width_mm: null, item_height_mm: null, thickness_mm: '3', brand: null, color: null, variant: null, ...x,
});

/** Kalem sorgusunu ve üç alış sorgusunu ayırır: kalemin kendi satırı, toplu alışın öteki tabakaları, aynı türün alışları. */
function costs(plates: unknown[], db: { own?: unknown[]; batch?: unknown[]; type?: unknown[] }) {
  const ds = {
    query: jest.fn(async (sql: string) =>
      /default_size_id/.test(sql) ? plates : /stock_movements/.test(sql) ? db.batch ?? [] : /template_id = ANY/.test(sql) ? db.type ?? [] : db.own ?? [],
    ),
  };
  const svc = new PlateCostService(ds as never, { baseCurrency: 'TRY' } as never);
  return ShopContext.forShop(SHOP, () => svc.forPlates(plates.map((p) => (p as { id: string }).id)));
}

describe('tabakanın m² maliyeti', () => {
  it('kesilince değişmez: alındığı ebada bölünür, kalan ebada değil', async () => {
    const r = await costs([plate('a', { widthMm: 500 })], { own: [row('a', 1000, { width_mm: '500' })] });
    expect(r.a.unitCost).toBe(500);
  });

  it('standarttan farklı ebatta alınan tabaka kendi ebadına bölünür', async () => {
    const p = plate('a', { defaultWidthMm: '2000', defaultHeightMm: '1000' });
    const r = await costs([p], { own: [row('a', 3000, { sheet_width_mm: '3000', sheet_height_mm: '2000' })] });
    expect(r.a.unitCost).toBe(500);
  });

  it('toplu alınan 2. tabaka, sonradan alınan başka malın değil kendi alışının fiyatını taşır', async () => {
    const r = await costs([plate('b')], {
      batch: [row('b', 1000)],
      type: [row('t', 4000, { thickness_mm: '10', purchase_date: new Date('2026-12-05') })],
    });
    expect(r.b).toMatchObject({ unitCost: 500, source: 'plate' });
  });

  it('alış kaydı olmayan parça aynı kalınlığın alışını kullanır; hiç yoksa türün son alışını', async () => {
    const type = [
      row('t', 4000, { thickness_mm: '10', purchase_date: new Date('2026-12-05') }),
      row('t', 6000, { thickness_mm: '15', purchase_date: new Date('2026-12-03') }),
      row('t', 1000, { thickness_mm: '3.00' }),
    ];
    const r = await costs([plate('c'), plate('d', { thicknessMm: 5 })], { type });
    expect(r.c).toMatchObject({ unitCost: 500, source: 'template' });
    expect(r.d.unitCost).toBe(2000);
  });
});
