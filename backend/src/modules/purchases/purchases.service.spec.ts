import { Between, IsNull, LessThanOrEqual, MoreThanOrEqual } from 'typeorm';
import { filterFrom, filterTo } from '../../common/utils/tr-day.util';
import { ShopContext } from '../../common/shop/shop-context';
import { PurchasesService } from './purchases.service';

/**
 * Alım geçmişi: tükenip stoktan düşen (soft-delete) malzemenin adı geçmiş
 * alımda görünmeye devam eder, silinmiş alımlar listelenmez.
 */
describe('PurchasesService.findAll', () => {
  function build() {
    const ordersRepo = { findAndCount: jest.fn(async () => [[], 0]) };
    const service = new PurchasesService(
      ordersRepo as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { get: jest.fn() } as never,
      {} as never,
      {} as never,
    );
    return { service, ordersRepo };
  }

  const query = (extra = {}) => ({ page: 1, limit: 20, skip: 0, ...extra }) as never;

  it('silinmiş plakayı yükler, silinmiş alımı dışarıda bırakır', async () => {
    const { service, ordersRepo } = build();
    await service.findAll(query());
    const args = (ordersRepo.findAndCount.mock.calls as unknown as Record<string, unknown>[][])[0][0];
    expect(args.withDeleted).toBe(true);
    expect((args.where as Record<string, unknown>).deletedAt).toEqual(IsNull());
    expect(args.relations).toEqual({ supplier: true, items: { plate: { template: { category: true, defaultSize: true } } } });
  });

  it('tarih süzgeci bitiş gününü kapsar; yalnız başlangıç ya da yalnız bitiş de geçerlidir', async () => {
    const where = async (q: object) => {
      const { service, ordersRepo } = build();
      await service.findAll(query(q));
      const args = (ordersRepo.findAndCount.mock.calls as unknown as { where: Record<string, unknown> }[][])[0][0];
      return args.where.purchaseDate;
    };
    const from = filterFrom('2026-12-01');
    const to = filterTo('2026-12-05');
    expect(await where({ from: '2026-12-01', to: '2026-12-05' })).toEqual(Between(from, to));
    expect(await where({ from: '2026-12-01' })).toEqual(MoreThanOrEqual(from));
    expect(await where({ to: '2026-12-05' })).toEqual(LessThanOrEqual(to));
  });

  it('tedarikçi süzgeci silinmiş alım koşulunu bozmaz', async () => {
    const { service, ordersRepo } = build();
    await service.findAll(query({ supplierId: 's1' }));
    const args = (ordersRepo.findAndCount.mock.calls as unknown as Record<string, unknown>[][])[0][0];
    expect(args.where).toMatchObject({ supplierId: 's1', deletedAt: IsNull() });
  });
});

describe('PurchasesService.create — stok hareketi belgesine bağlanır', () => {
  it('metre/adet girişi de (sonradan yazılan) alışa bağlanır', async () => {
    const updates: unknown[][] = [];
    const manager = {
      findOne: async (_e: unknown, q: { where: { id: string } }) => (q.where.id === 's' ? { id: 's' } : null),
      create: (_e: unknown, v: object) => ({ ...v }),
      save: async (v: object) => ({ ...v, id: 'alis' }),
      update: async (...a: unknown[]) => void updates.push(a),
    };
    const plates = {
      findMany: async () => new Map([['p', { id: 'p', measurementType: 'length' }]]),
      adjustStock: async (...a: unknown[]) => void (a[6] as { collectIds: string[] }).collectIds.push('hareket'),
    };
    const service = new PurchasesService(
      {} as never,
      plates as never,
      { resolveDefault: async () => ({ id: 'd' }) } as never,
      { transaction: (cb: (m: unknown) => unknown) => cb(manager) } as never,
      { computeVat: async () => null, resolveTermDays: async () => null, nextDocNo: async () => 'A-1' } as never,
      { get: jest.fn() } as never,
      {} as never,
      {} as never,
    );
    await ShopContext.run({}, () =>
      service.create({ supplierId: 's', items: [{ plateId: 'p', quantity: 2, unitPrice: 5 }] } as never, 'u'),
    );
    expect(updates).toHaveLength(1);
    expect(updates[0][2]).toEqual({ refType: 'purchase', refId: 'alis' });
    // Silinmiş (bulunamayan) tedarikçiye alım yazılamaz: borcu hiçbir ekranda görünmezdi.
    await expect(
      ShopContext.run({}, () => service.create({ supplierId: 'silinen', items: [{ plateId: 'p', quantity: 2, unitPrice: 5 }] } as never, 'u')),
    ).rejects.toThrow('Tedarikçi bulunamadı');
  });
});
