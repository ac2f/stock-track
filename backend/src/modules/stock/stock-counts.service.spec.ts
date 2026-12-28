import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ShopContext } from '../../common/shop/shop-context';
import { StockLevel } from '../materials/entities/stock-level.entity';
import { StockCount, StockCountLine } from './entities/stock-count.entity';
import { assertSheetCount, countLineId, countRevision, StockCountsService } from './stock-counts.service';

const SHOP = '11111111-1111-4111-8111-111111111111';
const admin = { userId: 'u1', isAdmin: true };
const member = { userId: 'u2', isAdmin: false };

function setup(opts: { count?: Partial<StockCount>; lines?: Partial<StockCountLine>[]; deletedPlates?: string[] } = {}) {
  const count = { id: 'c1', title: 'Yıl sonu', status: 'open', ...opts.count } as StockCount;
  const lines = (opts.lines ?? []) as StockCountLine[];
  const updates: { entity: unknown; where: unknown; patch: unknown }[] = [];
  const saved: unknown[] = [];
  const levelQb = {
    innerJoin: () => levelQb,
    where: () => levelQb,
    select: () => levelQb,
    andWhere: () => levelQb,
    getMany: async () => [
      { plateId: 'p1', warehouseId: 'w1', quantity: '10' },
      { plateId: 'p2', warehouseId: 'w1', quantity: '4' },
    ],
  };
  const manager = {
    getRepository: () => ({ createQueryBuilder: () => levelQb }),
    create: (_e: unknown, x: unknown) => ({ ...(x as object) }),
    save: jest.fn(async (...a: unknown[]) => {
      saved.push(a);
      return { id: 'c1', ...(a[0] as object) };
    }),
    findOne: jest.fn(async (e: unknown, o: { where: { id: string } }) => {
      if (e === StockCount) return count;
      return opts.deletedPlates?.includes(o.where.id) ? null : { id: o.where.id };
    }),
    find: jest.fn(async () => lines),
    query: jest.fn(async () => []),
    update: jest.fn(async (entity: unknown, where: unknown, patch: unknown) => {
      updates.push({ entity, where, patch });
    }),
  };
  const dataSource = { transaction: (cb: (m: unknown) => unknown) => cb(manager), manager };
  const plates = { adjustStock: jest.fn(async () => undefined) };
  const audit = { record: jest.fn(async () => undefined) };
  const service = new StockCountsService(dataSource as never, plates as never, {} as never, audit as never, { get: () => undefined } as never);
  return { service, plates, audit, updates, manager, saved };
}

describe('stok sayımı', () => {
  it('oturum açmak stoğa dokunmaz; satırlar beklenen miktarla yazılır', async () => {
    const { service, plates, saved } = setup();
    await ShopContext.forShop(SHOP, () => service.create({ title: 'Raf A' }, admin));
    expect(plates.adjustStock).not.toHaveBeenCalled();
    const lineSave = saved.find((a) => Array.isArray((a as unknown[])[1])) as unknown[];
    expect((lineSave[1] as { expectedQty: number }[]).map((l) => l.expectedQty)).toEqual([10, 4]);
  });

  it('satır kimliği sıraya değil kaleme bağlıdır (yerelde sayılan miktar merkezde başka kaleme yazılmaz)', async () => {
    const { service, saved } = setup();
    await ShopContext.forShop(SHOP, () => service.create({}, admin));
    const lines = (saved.find((a) => Array.isArray((a as unknown[])[1])) as unknown[])[1] as { id: string; plateId: string }[];
    expect(lines.map((l) => l.id)).toEqual(lines.map((l) => countLineId('c1', l.plateId, 'w1')));
    expect(new Set(lines.map((l) => l.id)).size).toBe(2);
    expect(lines.every((l) => ShopContext.isUuid(l.id))).toBe(true);
    expect(countLineId('c2', 'p1', 'w1')).not.toBe(countLineId('c1', 'p1', 'w1'));
  });

  it('yönetici olmayan onaylayamaz ve hiçbir şey yazılmaz', async () => {
    const { service, plates } = setup();
    await expect(service.approve('c1', member)).rejects.toThrow(ForbiddenException);
    expect(plates.adjustStock).not.toHaveBeenCalled();
  });

  it('onayda yalnız farkı (sayılan − beklenen) "sayım" hareketi olarak uygular', async () => {
    const { service, plates, audit, updates } = setup({
      lines: [
        { id: 'l1', plateId: 'p1', warehouseId: 'w1', expectedQty: 10, countedQty: 7 },
        { id: 'l2', plateId: 'p2', warehouseId: 'w1', expectedQty: 4, countedQty: 4 },
        { id: 'l3', plateId: 'p3', warehouseId: 'w1', expectedQty: 2, countedQty: null },
        { id: 'l4', plateId: 'p4', warehouseId: 'w1', expectedQty: 0, countedQty: 3 },
      ],
    });
    const r = await ShopContext.forShop(SHOP, () => service.approve('c1', admin));
    expect(r).toEqual({ applied: 2, unchanged: 1, skipped: 1 });
    expect(plates.adjustStock).toHaveBeenCalledTimes(2);
    expect(plates.adjustStock).toHaveBeenCalledWith('p1', 'w1', -3, null, expect.anything(), true, expect.objectContaining({ type: 'count', refType: 'stock_count', refId: 'c1' }));
    expect(plates.adjustStock).toHaveBeenCalledWith('p4', 'w1', 3, null, expect.anything(), true, expect.anything());
    expect(updates.some((u) => (u.patch as { status?: string }).status === 'approved')).toBe(true);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'approve', entity: 'stock_counts' }));
  });

  it('ekranda görülmeyen giriş varsa onaylanmaz', async () => {
    const line = (id: string, countedQty: number | null) => ({ id, plateId: 'p' + id, warehouseId: 'w1', expectedQty: 10, countedQty });
    const seen = countRevision([line('1', 9), line('2', null)]);
    const t = setup({ lines: [line('2', 1), line('1', 9)] });
    await expect(ShopContext.forShop(SHOP, () => t.service.approve('c1', admin, seen))).rejects.toMatchObject({ status: 409 });
    expect(t.plates.adjustStock).not.toHaveBeenCalled();
    const same = setup({ lines: [line('2', null), { ...line('1', 9), countedQty: '9.00' as never }] });
    await ShopContext.forShop(SHOP, () => same.service.approve('c1', admin, seen));
    expect(same.plates.adjustStock).toHaveBeenCalledTimes(1);
  });

  it('arada tükenen/silinen kalemi sayım onayında canlandırmaz', async () => {
    const { service, plates } = setup({
      deletedPlates: ['p1'],
      lines: [{ id: 'l1', plateId: 'p1', warehouseId: 'w1', expectedQty: 1, countedQty: 1.5 }],
    });
    const r = await ShopContext.forShop(SHOP, () => service.approve('c1', admin));
    expect(r.skipped).toBe(1);
    expect(plates.adjustStock).not.toHaveBeenCalled();
  });

  it('kapanmış (onaylı/iptal) sayım yeniden onaylanamaz ya da değiştirilemez', async () => {
    const { service, plates } = setup({ count: { status: 'approved' } });
    await expect(service.approve('c1', admin)).rejects.toThrow(BadRequestException);
    await expect(service.cancel('c1')).rejects.toThrow(BadRequestException);
    await expect(service.saveLines('c1', { lines: [] }, admin)).rejects.toThrow(BadRequestException);
    expect(plates.adjustStock).not.toHaveBeenCalled();
  });

  it('iptal stoğa dokunmaz', async () => {
    const { service, plates, updates } = setup();
    await ShopContext.forShop(SHOP, () => service.cancel('c1'));
    expect(plates.adjustStock).not.toHaveBeenCalled();
    expect((updates[0].patch as { status: string }).status).toBe('cancelled');
  });
});

/** Gün içinde sayım: açılıştan sonra satılan mal sayılırken zaten rafta değildir; ikinci kez düşülmez. */
describe('stok sayımı — beklenen miktar sayım anındadır', () => {
  function build(line: Partial<StockCountLine>, level: number | null) {
    const query = jest.fn(async (..._a: unknown[]): Promise<unknown[]> => []);
    const updates: Record<string, unknown>[] = [];
    const repo = {
      find: jest.fn(async () => [{ id: 'l1', plateId: 'p1', warehouseId: 'w1', expectedQty: 10, countedQty: null, ...line }]),
      update: jest.fn(async (_w: unknown, patch: Record<string, unknown>) => {
        updates.push(patch);
      }),
    };
    const manager = {
      findOne: jest.fn(async (e: unknown) => (e === StockCount ? { id: 'c1', status: 'open' } : level == null ? null : { quantity: level })),
      find: jest.fn(async () => [{ id: 'p1', sku: 'SRT-1', measurementType: 'length' }]),
      getRepository: () => repo,
      query,
    };
    const ds = { transaction: (cb: (m: unknown) => unknown) => cb(manager), manager };
    const service = new StockCountsService(ds as never, {} as never, {} as never, {} as never, { get: () => undefined } as never);
    return { service, updates, query };
  }

  it('sayılan girilince beklenen, o anki stok olur', async () => {
    const { service, updates } = build({}, 7);
    await service.saveLines('c1', { lines: [{ lineId: 'l1', countedQty: 7 }] }, admin);
    expect(updates[0]).toMatchObject({ countedQty: 7, expectedQty: 7 });
  });

  it('yerelde sayılıp sonradan gelen sayımda beklenen, sayıldığı andaki stoktur (sonraki satış geri alınmaz)', async () => {
    const { service, updates, query } = build({}, 380);
    query.mockResolvedValue([{ sum: '-10' }]);
    const at = new Date('2026-12-28T09:00:00Z');
    const spy = jest.spyOn(ShopContext, 'current').mockReturnValue({ sync: { replay: { occurredAt: at } } } as never);
    const shop = jest.spyOn(ShopContext, 'requireShopId').mockReturnValue(SHOP);
    await service.saveLines('c1', { lines: [{ lineId: 'l1', countedQty: 385 }] }, admin);
    spy.mockRestore();
    shop.mockRestore();
    expect(updates[0]).toMatchObject({ countedQty: 385, expectedQty: 390 });
    expect(query.mock.calls[0][1]).toEqual([SHOP, 'p1', 'w1', at]);
  });

  it('aynı sayı yeniden gönderilirse (otomatik kayıt) beklenen değişmez', async () => {
    const { service, updates } = build({ countedQty: 7, expectedQty: 7 }, 6);
    await service.saveLines('c1', { lines: [{ lineId: 'l1', countedQty: 7 }] }, admin);
    expect(updates[0]).not.toHaveProperty('expectedQty');
  });

  it('başka sayıma ait satır reddedilir', async () => {
    const { service } = build({}, 7);
    await expect(service.saveLines('c1', { lines: [{ lineId: 'x', countedQty: 1 }] }, admin)).rejects.toThrow('ait olmayan');
  });
});

describe('assertSheetCount', () => {
  const sheet = { measurementType: 'area', sku: 'PLK-1' } as never;
  it('tabaka satırı tek tabakadır: 1 ya da 0', () => {
    expect(() => assertSheetCount(sheet, 1, 1)).not.toThrow();
    expect(() => assertSheetCount(sheet, 0, 1)).not.toThrow();
    expect(() => assertSheetCount(sheet, 3, 1)).toThrow(/tek tabakadır/);
    expect(() => assertSheetCount(sheet, 0.5, 1)).toThrow();
    expect(() => assertSheetCount(sheet, 3, 3)).not.toThrow(); // eskiden çok adetle kalmış kayıt
  });
  it('öteki malzemede sınır yok', () => {
    expect(() => assertSheetCount({ measurementType: 'length', sku: 'SRT-1' } as never, 12.5, 1)).not.toThrow();
  });
});

/** Müşteriye devredilen tabakanın geride işletmeye ait boş (0) satırı kalır; sayım tabakanın kendisini silmemeli. */
describe('stok sayımı — başka yerde duran tabaka', () => {
  const build = (line: { expectedQty: number; countedQty: number }, levels: { quantity: number; warehouseId: string; ownerCustomerId: string | null }[]) => {
    const own = levels.find((l) => l.ownerCustomerId === null && l.warehouseId === 'w1');
    const manager = {
      findOne: async (e: unknown) =>
        e === StockCount ? { id: 'c1', title: 'S', status: 'open' } : e === StockLevel ? own ?? null : { id: 'p1', sku: 'T-1', measurementType: 'area' },
      find: async (e: unknown) =>
        e === StockLevel ? levels.filter((l) => l.quantity > 0) : [{ id: 'l1', plateId: 'p1', warehouseId: 'w1', ...line }],
      update: async () => undefined,
    };
    const plates = { adjustStock: jest.fn(async () => undefined), removeMissingSheet: jest.fn(async () => undefined) };
    const ds = { transaction: (cb: (m: unknown) => unknown) => cb({ ...manager, query: async () => [] }), manager };
    const service = new StockCountsService(ds as never, plates as never, {} as never, { record: async () => undefined } as never, { get: () => undefined } as never);
    return { plates, approve: () => ShopContext.forShop(SHOP, () => service.approve('c1', admin)) };
  };
  const customers = { quantity: 1, warehouseId: 'w1', ownerCustomerId: 'm1' };

  it('müşterinin tabakası 0 sayılınca silinmez, 1 sayılınca ikinci tabaka açılmaz', async () => {
    const empty = { quantity: 0, warehouseId: 'w1', ownerCustomerId: null };
    const zero = build({ expectedQty: 0, countedQty: 0 }, [empty, customers]);
    expect(await zero.approve()).toMatchObject({ applied: 0, unchanged: 1 });
    expect(zero.plates.removeMissingSheet).not.toHaveBeenCalled();
    await expect(build({ expectedQty: 0, countedQty: 1 }, [empty, customers]).approve()).rejects.toThrow('müşteriye ait ya da başka depoda');
    // Sayıldıktan sonra devredildi: işletme stoğu zaten 0, eksiye düşmez.
    const late = build({ expectedQty: 1, countedQty: 0 }, [empty, customers]);
    await late.approve();
    expect(late.plates.adjustStock).not.toHaveBeenCalled();
  });

  it('başka depodaki tabaka durur; hiçbir yerde olmayan listeden kalkar', async () => {
    const here = { quantity: 1, warehouseId: 'w1', ownerCustomerId: null };
    const other = build({ expectedQty: 0, countedQty: 0 }, [{ ...here, warehouseId: 'w2' }]);
    await other.approve();
    expect(other.plates.removeMissingSheet).not.toHaveBeenCalled();
    const gone = build({ expectedQty: 1, countedQty: 0 }, [here]);
    await gone.approve();
    expect(gone.plates.removeMissingSheet).toHaveBeenCalled();
  });
});
