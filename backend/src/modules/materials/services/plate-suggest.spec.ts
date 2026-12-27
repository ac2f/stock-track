import { ShopContext } from '../../../common/shop/shop-context';
import { PlatesService } from './plates.service';
import { fitsSheet, LAST_PURCHASE_SQL, PlateSuggestService, rankOffcuts, suggestQty } from './plate-suggest.service';

describe('plate-suggest helpers', () => {
  it('fitsSheet: döndürerek de sığar', () => {
    expect(fitsSheet(1000, 500, 900, 400)).toBe(true);
    expect(fitsSheet(500, 1000, 900, 400)).toBe(true);
    expect(fitsSheet(800, 500, 900, 400)).toBe(false);
    expect(fitsSheet(0, 500, 10, 10)).toBe(false);
  });

  it('rankOffcuts: sığmayanı eler, az fireyi öne alır', () => {
    const r = rankOffcuts(
      [
        { id: 'a', widthMm: 2000, heightMm: 1000 },
        { id: 'b', widthMm: 600, heightMm: 500 },
        { id: 'c', widthMm: 300, heightMm: 300 },
      ],
      500,
      500,
    );
    expect(r.map((x) => x.id)).toEqual(['b', 'a']);
    expect(r[0].wasteRatio).toBeCloseTo(1 - 250000 / 300000);
  });

  it('suggestQty: seviyenin iki katına tamamlar', () => {
    expect(suggestQty(2, 5)).toBe(8);
    expect(suggestQty(-3, 5)).toBe(10);
    expect(suggestQty(0, 0)).toBe(1);
    expect(suggestQty(1, 1)).toBe(1);
  });
});

describe('reorderSuggestions', () => {
  it('tam tabaka ebadını verir; aynı malın fiyatı yoksa uydurmaz, tedarikçisi silinmişse gruplamaz', async () => {
    const row = { sku: 'A', qty: '1', reorder: '3', supplier_phone: null, purchase_date: null, sheet_w: '2050.00', sheet_h: '3050.00' };
    const query = jest.fn().mockResolvedValue([
      { ...row, id: '1', supplier_id: 's', supplier_name: 'Dost', unit_price: '3000' },
      { ...row, id: '2', supplier_id: null, supplier_name: null, unit_price: null },
    ]);
    const svc = new PlateSuggestService({ query } as never, { findMany: async () => new Map() } as never);
    const groups = await ShopContext.run({ shopId: 'shop' } as never, () => svc.reorderSuggestions());
    expect(groups.map((g) => [g.supplier?.name ?? null, g.estimatedTotal])).toEqual([['Dost', 15000], [null, 0]]);
    expect(groups[0].lines[0]).toMatchObject({ sheetWidthMm: 2050, sheetHeightMm: 3050, suggestedQty: 5 });
    // Fiyat ve tarih yalnız aynı malın alımından; silinen tedarikçi önerilmez.
    expect(LAST_PURCHASE_SQL).toContain('CASE WHEN m.same THEN m.unit_price END');
    expect(LAST_PURCHASE_SQL).toContain('s.deleted_at IS NULL');
  });
});

describe('uyarı seviyesi', () => {
  it('tabakada değişince takımın öteki tabakalarına da yazılır; başka alan değişince dokunulmaz', async () => {
    const query = jest.fn().mockResolvedValue([]);
    const plate = { id: 'p1', measurementType: 'area', widthMm: 100, heightMm: 100 };
    const svc = Object.assign(Object.create(PlatesService.prototype), {
      platesRepo: { update: jest.fn(), query },
      findOne: jest.fn().mockResolvedValue(plate),
    }) as PlatesService;
    await svc.update('p1', { addedAt: '2026-12-01' } as never);
    expect(query).not.toHaveBeenCalled();
    await svc.update('p1', { reorderLevel: 2 } as never);
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][1]).toEqual(['p1', 2]);
    expect(query.mock.calls[0][0]).toContain('UPDATE material_plates SET reorder_level');
  });
});
