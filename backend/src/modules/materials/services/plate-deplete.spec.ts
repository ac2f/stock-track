import { PlatesService } from './plates.service';

/** Eski ekrandan "stoktan çıkar": kişinin görmediği mal da siliniyordu. */
describe('PlatesService.deplete — ekranda görülen stok', () => {
  const run = async (quantity: number, owners: string[], seen?: { expectedQuantity?: number; seenOwnerIds?: string[] }) => {
    const plate = { id: 'p', quantityInStock: quantity, isActive: true };
    const softRemove = jest.fn();
    const manager = {
      findOne: async () => plate,
      find: async () => [{ ownerCustomerId: null, quantity }, ...owners.map((ownerCustomerId) => ({ ownerCustomerId, quantity: 3 }))],
      save: jest.fn(),
      softRemove,
    };
    const service = Object.assign(Object.create(PlatesService.prototype), {
      dataSource: { transaction: (cb: (m: unknown) => unknown) => cb(manager), options: {} },
      clearLevels: jest.fn(),
    }) as PlatesService;
    const error = await service.deplete('p', seen).then(() => null, (e: { status?: number }) => e.status ?? e);
    return { error, removed: softRemove.mock.calls.length };
  };

  it('görülenden fazla mal ya da görülmeyen müşteri malı varsa çıkarılmaz', async () => {
    expect(await run(60, [], { expectedQuantity: 10, seenOwnerIds: [] })).toEqual({ error: 409, removed: 0 });
    expect(await run(7, ['c'], { expectedQuantity: 10, seenOwnerIds: [] })).toEqual({ error: 409, removed: 0 });
  });

  it('görülen kadar ya da daha azsa çıkarılır; bilgi gelmezse eskisi gibi', async () => {
    expect(await run(7, ['c'], { expectedQuantity: 10, seenOwnerIds: ['c'] })).toEqual({ error: null, removed: 1 });
    expect(await run(60, ['c'])).toEqual({ error: null, removed: 1 });
  });
});
