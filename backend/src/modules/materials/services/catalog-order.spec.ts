import { ShopContext } from '../../../common/shop/shop-context';
import { MaterialBrandsService } from './material-brands.service';
import { MaterialSizesService } from './material-sizes.service';
import { MaterialThicknessesService } from './material-thicknesses.service';
import { PriceRulesService } from './price-rules.service';

const SHOP = 'cfb551da-5b7d-46cc-8276-6299624dd0a7';
const later = () => new Promise((r) => setTimeout(r, 2));

/** Bellekteki depo: okuma ve yazma araya başka istek girebilecek kadar sürer. */
function repo() {
  const rows: Record<string, unknown>[] = [];
  return {
    rows,
    find: async () => (await later(), [...rows]),
    create: (x: object) => ({ ...x }),
    save: async (x: Record<string, unknown>) => (await later(), rows.push(Object.assign(x, { id: `k${rows.length}` })), x),
  };
}

describe('aynı anda aynı kayıt', () => {
  it('katalogda kopya açılmaz, herkes aynı kaydı alır', async () => {
    const [b, s, t] = [repo(), repo(), repo()];
    const brands = new MaterialBrandsService(b as never, {} as never, {} as never, {} as never);
    const sizes = Object.assign(Object.create(MaterialSizesService.prototype), { sizesRepo: s }) as MaterialSizesService;
    const thick = Object.assign(Object.create(MaterialThicknessesService.prototype), { thicknessesRepo: t }) as MaterialThicknessesService;
    await ShopContext.forShop(SHOP, async () => {
      const got = await Promise.all([1, 2, 3].map(() => brands.create({ categoryId: 'c', name: 'Marka' })));
      expect(new Set(got.map((x) => x.id)).size).toBe(1);
      await Promise.all([1, 2, 3].map(() => sizes.create({ categoryId: 'c', widthMm: 10, heightMm: 20 })));
      await Promise.all([1, 2, 3].map(() => thick.create({ categoryId: 'c', valueMm: 3 })));
    });
    expect([b.rows.length, s.rows.length, t.rows.length]).toEqual([1, 1, 1]);
  });

  it('çatıda aynı malzemecinin çift fiyatı kaydederken teke iner, referans olan kalır', async () => {
    const log: unknown[] = [];
    const m = {
      query: async () => log.push('kilit'),
      find: async () => [{ id: 'yeni' }, { id: 'ref', note: null }],
      softRemove: async (x: { id: string }[]) => log.push(['sil', x.map((e) => e.id)]),
      update: async (_: unknown, id: string, v: { price: number }) => log.push(['yaz', id, v.price]),
    };
    const service = Object.assign(Object.create(PriceRulesService.prototype), {
      rulesRepo: { manager: { transaction: (fn: (x: unknown) => unknown) => fn(m) } },
      suppliers: { findOne: async () => ({}) },
      currency: { baseCurrency: 'TRY' },
      findOne: async () => ({ id: 'r', referenceEntryId: 'ref', entries: [] }),
      get: async () => null,
    }) as PriceRulesService;
    await ShopContext.forShop(SHOP, () => service.upsertEntry('r', { supplierId: 's', price: 20 }));
    expect(log).toEqual(['kilit', ['sil', ['yeni']], ['yaz', 'ref', 20]]);
  });
});
