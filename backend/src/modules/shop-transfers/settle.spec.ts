import { MeasurementType } from '../../common/enums/measurement-type.enum';
import { ShopContext } from '../../common/shop/shop-context';
import { ShopTransfersService } from './shop-transfers.service';

type Priv = {
  settle(a: object): Promise<string>;
  linkedCustomer(shopId: string, name: string): Promise<{ id: string }>;
  linkedSupplier(shopId: string, name: string): Promise<{ id: string }>;
  assertAvailable(lines: object[]): void;
};
const build = (over: object) => Object.assign(Object.create(ShopTransfersService.prototype), over) as Priv;
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const tick = () => new Promise((r) => setTimeout(r, 2));

/** Danışma kilidi olan küçük bir veritabanı: kilitli işlemler sırayla yürür. */
function fakeDb() {
  const rows: { id: string; linkedShopId: string }[] = [];
  let tail: Promise<unknown> = Promise.resolve();
  const findOne = async () => {
    const hit = rows[0] ?? null;
    await tick();
    return hit;
  };
  const save = async (x: { linkedShopId: string }) => {
    await tick();
    const row = { ...x, id: `k${rows.length + 1}` };
    rows.push(row);
    return row;
  };
  const dataSource = {
    transaction: async (fn: (m: object) => Promise<unknown>) => {
      let release: () => void = () => undefined;
      const manager = {
        query: async (sql: string) => {
          if (!sql.includes('pg_advisory_xact_lock')) return [];
          const before = tail;
          tail = new Promise<void>((r) => (release = r));
          await before;
          return [];
        },
        findOne: () => findOne(),
        create: (_: unknown, x: object) => x,
        save,
      };
      return fn(manager).finally(() => release());
    },
  };
  const repo = { findOne, create: (x: object) => x, save };
  return { rows, dataSource, repo };
}

describe('İşletmeler arası işlem', () => {
  it('aynı işletmeyle aynı anda yapılan ilk işlemler tek cari ve tek tedarikçi açar', async () => {
    for (const kind of ['linkedCustomer', 'linkedSupplier'] as const) {
      const db = fakeDb();
      const svc = build({ customersRepo: db.repo, suppliersRepo: db.repo, dataSource: db.dataSource, limits: { assertCanAdd: async () => undefined } });
      const got = await ShopContext.forShop(A, () => Promise.all([1, 2, 3, 4].map(() => svc[kind](B, 'Komşu'))));
      expect(db.rows).toHaveLength(1);
      expect(new Set(got.map((g) => g.id)).size).toBe(1);
    }
  });

  it('satış, alıcının onayladığı tutarla yazılır: satıcının KDV ayarı üstüne eklenmez', async () => {
    const persist = jest.fn(async () => ({ result: { sale: { id: 's', saleTotal: 1000 } }, event: {} }));
    const manager = { query: async () => [], save: async (x: object) => ({ ...x, id: 't' }), create: (_: unknown, x: object) => x };
    const plate = { id: 'p', name: 'Vida', measurementType: MeasurementType.PIECE };
    const svc = build({
      buildLines: async () => [{ plate, area: false, quantity: 10, unitPrice: 100, lineTotal: 1000, widthMm: null, heightMm: null }],
      sourceCatalog: async () => new Map(),
      linkedCustomer: async () => ({ id: 'c' }),
      linkedSupplier: async () => ({ id: 'd' }),
      nextNo: async () => 'DA-2026-0001',
      receive: async () => ({ purchaseOrderId: 'o', items: [] }),
      linkTransferMovements: async () => undefined,
      dataSource: { transaction: (fn: (m: object) => unknown) => fn(manager) },
      salesService: { persist },
      eventEmitter: { emit: () => true },
      logger: { log: () => undefined },
    });
    await svc.settle({ fromShopId: A, toShopId: B, fromName: 'A', toName: 'B', items: [], currency: 'TRY', transferDate: new Date(), note: null });
    expect((persist.mock.calls as unknown as [unknown, { vatMode?: string }][])[0][1].vatMode).toBe('none');
  });

  it('alan işletmenin alışı tedarikçi hesabına borç yazılır; tedarikçi silinmişse durur', async () => {
    const saved: Record<string, unknown>[] = [];
    const run = (supplier: object | null) => {
      const manager = {
        findOne: async () => supplier,
        create: (_: unknown, x: object) => x,
        save: async (x: Record<string, unknown>) => (saved.push(x), { ...x, id: 'o' }),
      };
      const svc = build({ warehouses: { resolveDefault: async () => ({ id: 'w' }) }, warehousesService: { resolveDefault: async () => ({ id: 'w' }) } }) as unknown as {
        receive(m: object, o: object): Promise<{ purchaseOrderId: string }>;
      };
      return ShopContext.forShop(B, () =>
        svc.receive(manager, { lines: [], templateIds: new Map(), supplierId: 'd', actorId: 'u', transferDate: new Date(), currency: 'TRY', note: '', movementIds: [] }),
      );
    };
    await run({ id: 'd' });
    expect(saved[0]).toMatchObject({ supplierId: 'd', onCredit: true });
    await expect(run(null)).rejects.toThrow('Tedarikçi bulunamadı');
  });

  it('aynı kalem birden çok satırdaysa toplamı stokla karşılaştırılır', () => {
    const plate = { id: 'p', name: 'Vida', isActive: true, quantityInStock: 40 };
    const line = (quantity: number) => ({ plate, area: false, quantity });
    const svc = build({});
    expect(() => svc.assertAvailable([line(20), line(20)])).not.toThrow();
    expect(() => svc.assertAvailable([line(30), line(30)])).toThrow('yeterli miktar yok');
  });

  it('geri alma talebinden vazgeçildiyse karşı tarafın onayı belgeyi geri almaz', async () => {
    const reversed = jest.fn();
    const manager = {
      query: async () => [],
      // Onay okunduktan sonra talep geri çekilmiş: kilit altında talep yok.
      findOne: async () => ({ id: 't', status: 'completed', cancelRequestedByShopId: null }),
      find: async () => [],
      update: reversed,
    };
    const svc = build({
      dataSource: { transaction: async (fn: (m: object) => Promise<unknown>) => fn(manager) },
      salesService: { reverseSale: reversed },
    }) as unknown as { reverse(t: object, a: object, by?: string): Promise<void> };
    await expect(svc.reverse({ id: 't', fromShopId: A, toShopId: B, saleId: 's' }, { id: 'u' }, B)).rejects.toThrow('vazgeçildi');
    expect(reversed).not.toHaveBeenCalled();
  });

  it('karşı taraf aynı anda onayladıysa "vazgeçildi" denmez', async () => {
    const update = jest.fn(async () => ({ affected: 0 }));
    const svc = build({ transfersRepo: { update } }) as unknown as { clearCancelRequest(id: string, by: string): Promise<void> };
    await expect(svc.clearCancelRequest('t', B)).rejects.toThrow('karara bağlandı');
    expect(update).toHaveBeenCalledWith({ id: 't', status: 'completed', cancelRequestedByShopId: B }, expect.anything());
  });
});
