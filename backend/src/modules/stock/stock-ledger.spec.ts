import { ShopContext } from '../../common/shop/shop-context';
import { StockLevel } from '../materials/entities/stock-level.entity';
import { PlatesService } from '../materials/services/plates.service';
import { StockMovement } from './entities/stock-movement.entity';

import { stockUnitOf } from './stock-ledger.service';

const SHOP = '11111111-1111-4111-8111-111111111111';

/** Bellekte seviye + hareket tutan sahte transaction yöneticisi (adjustStock'un kullandığı yüzey). */
function fakeManager() {
  const levels: StockLevel[] = [];
  const movements: StockMovement[] = [];
  const plate = { id: 'p1', unitOfMeasure: 'adet', quantityInStock: 0, reorderLevel: null };
  const slRepo = {
    findOne: async ({ where }: { where: Record<string, unknown> }) =>
      levels.find(
        (l) =>
          l.plateId === where.plateId &&
          l.warehouseId === where.warehouseId &&
          (l.ownerCustomerId ?? null) === (typeof where.ownerCustomerId === 'object' || where.ownerCustomerId == null ? null : where.ownerCustomerId),
      ) ?? null,
    create: (x: Partial<StockLevel>) => ({ ...x }) as StockLevel,
    save: async (l: StockLevel) => {
      if (!levels.includes(l)) levels.push(l);
      return l;
    },
  };
  const plateRepo = {
    increment: async (_w: unknown, _c: string, d: number) => {
      plate.quantityInStock += d;
    },
    findOne: async () => plate,
  };
  const manager = {
    queryRunner: { isTransactionActive: true },
    query: async () => undefined,
    getRepository: (e: unknown) => (e === StockLevel ? slRepo : plateRepo),
    create: (_e: unknown, x: unknown) => ({ ...(x as object) }),
    save: async (_e: unknown, x: StockMovement) => {
      movements.push(x);
      return { ...x, id: `m${movements.length}` };
    },
  };
  return { manager, levels, movements, plate };
}

describe('stok hareket defteri', () => {
  const service = new PlatesService(
    {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never,
    {} as never, {} as never, { emit: jest.fn() } as never, {} as never, { get: () => undefined } as never,
  );

  const run = <T>(fn: () => Promise<T>) => ShopContext.forShop(SHOP, fn);

  it('bakiye, hareketlerin toplamına eşit kalır (giriş, satış, iade, düzeltme)', async () => {
    const { manager, levels, movements } = fakeManager();
    await run(async () => {
      const m = manager as never;
      await service.adjustStock('p1', 'w1', 10, null, m, false, { type: 'purchase', refType: 'purchase' });
      await service.adjustStock('p1', 'w1', -3, null, m, false, { type: 'sale', refType: 'sale' });
      await service.adjustStock('p1', 'w1', 1, null, m, false, { type: 'return', refType: 'sale' });
      await service.adjustStock('p1', 'w1', -2.5, null, m);
    });
    const total = movements.reduce((n, x) => n + Number(x.quantity), 0);
    expect(total).toBe(5.5);
    expect(Number(levels[0].quantity)).toBe(total);
    expect(movements.map((x) => x.type)).toEqual(['purchase', 'sale', 'return', 'adjustment']);
    expect(movements.map((x) => Number(x.balanceAfter))).toEqual([10, 7, 8, 5.5]);
  });

  it('depo ve sahip ayrı bakiye tutar; her biri kendi hareket toplamına eşit', async () => {
    const { manager, levels, movements } = fakeManager();
    await run(async () => {
      const m = manager as never;
      await service.adjustStock('p1', 'w1', 8, null, m);
      await service.adjustStock('p1', 'w2', 4, null, m);
      await service.adjustStock('p1', 'w1', 6, 'c1', m);
      await service.adjustStock('p1', 'w1', -2, 'c1', m, false, { type: 'ownership' });
    });
    for (const l of levels) {
      const sum = movements
        .filter((x) => x.warehouseId === l.warehouseId && (x.ownerCustomerId ?? null) === (l.ownerCustomerId ?? null))
        .reduce((n, x) => n + Number(x.quantity), 0);
      expect(Number(l.quantity)).toBe(sum);
    }
    expect(levels).toHaveLength(3);
  });

  it('yetersiz stokta hata verir ve hareket yazmaz', async () => {
    const { manager, movements } = fakeManager();
    await run(async () => {
      await service.adjustStock('p1', 'w1', 2, null, manager as never);
      await expect(service.adjustStock('p1', 'w1', -5, null, manager as never)).rejects.toThrow(/Yetersiz/);
    });
    expect(movements).toHaveLength(1);
  });

  it('eksiye düşmüş metrajlı stoğa iade reddedilmez (iş silinebilsin)', async () => {
    const { manager, levels } = fakeManager();
    await run(async () => {
      await service.adjustStock('p1', 'w1', -8, null, manager as never, true);
      await service.adjustStock('p1', 'w1', 5, null, manager as never, false, { type: 'return' });
    });
    expect(Number(levels[0].quantity)).toBe(-3);
  });

  it('sıfır miktarlı değişimde satır yazmaz', async () => {
    const { manager, movements } = fakeManager();
    await run(() => service.adjustStock('p1', 'w1', 0, null, manager as never));
    expect(movements).toHaveLength(0);
  });

  it('kullanıcıyı bağlamdan, kaynağı çağırandan yazar', async () => {
    const { manager, movements } = fakeManager();
    await ShopContext.run({ shopId: SHOP, userId: 'u9' }, () =>
      service.adjustStock('p1', 'w1', 1, null, manager as never, false, { type: 'sale', refType: 'sale', refId: 'r1', note: 'n' }),
    );
    expect(movements[0]).toMatchObject({ userId: 'u9', refType: 'sale', refId: 'r1', note: 'n' });
  });
});

it('tabakanın miktarı adet, ötekiler kendi birimiyle yazılır', () => {
  expect(stockUnitOf({ measurementType: 'area', unitOfMeasure: 'm2' })).toBe('adet');
  expect(stockUnitOf({ measurementType: 'length', unitOfMeasure: 'm' })).toBe('m');
  expect(stockUnitOf(null, 'kg')).toBe('kg');
});
