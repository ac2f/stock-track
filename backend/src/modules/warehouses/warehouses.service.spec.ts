import { WarehousesService } from './warehouses.service';

const W = [{ id: 'merkez', code: 'MERKEZ' }, { id: 'iki', code: 'IKI' }];

function setup(levels: { plateId: string; warehouseId: string; quantity: number; ownerCustomerId?: string }[]) {
  const manager = {
    getRepository: () => ({ findOne: async () => W[0] }),
    find: jest.fn(async (e: { name: string }) =>
      e.name === 'Warehouse' ? W : levels.map((l) => ({ ownerCustomerId: null, ...l })),
    ),
  };
  return (needs: { plateId: string; quantity: number; ownerCustomerId?: string | null }[]) =>
    new WarehousesService({} as never).resolveDefault('MERKEZ', manager as never, needs).then((w) => w.id);
}

describe('depo seçilmediyse malın durduğu depo', () => {
  it('mal yalnız ikinci depodaysa oradan düşer', async () => {
    expect(await setup([{ plateId: 'p', warehouseId: 'iki', quantity: 10 }])([{ plateId: 'p', quantity: 3 }])).toBe('iki');
  });

  it('varsayılan depo yetiyorsa o kalır', async () => {
    const pick = setup([
      { plateId: 'p', warehouseId: 'merkez', quantity: 3 },
      { plateId: 'p', warehouseId: 'iki', quantity: 100 },
    ]);
    expect(await pick([{ plateId: 'p', quantity: 3 }])).toBe('merkez');
    expect(await pick([{ plateId: 'p', quantity: 2 }, { plateId: 'p', quantity: 2 }])).toBe('iki'); // toplam 4
  });

  it('hiçbir depoda yoksa ve kalem yoksa varsayılan', async () => {
    expect(await setup([])([{ plateId: 'p', quantity: 1 }])).toBe('merkez');
    expect(await setup([])([])).toBe('merkez');
  });

  it('müşterinin malı işletme stoğu sayılmaz', async () => {
    const pick = setup([{ plateId: 'p', warehouseId: 'iki', quantity: 10, ownerCustomerId: 'c' }]);
    expect(await pick([{ plateId: 'p', quantity: 1 }])).toBe('merkez');
    expect(await pick([{ plateId: 'p', quantity: 1, ownerCustomerId: 'c' }])).toBe('iki');
  });
});
