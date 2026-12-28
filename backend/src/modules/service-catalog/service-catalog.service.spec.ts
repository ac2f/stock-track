import { ShopContext } from '../../common/shop/shop-context';
import { ServiceCatalogService } from './service-catalog.service';

describe('ServiceCatalogService.updateType', () => {
  it('hizmet başka gruba taşınırken yüklü eski grup nesnesi kayda gitmez', async () => {
    const stored = { id: 't1', name: 'Büküm', groupId: 'g1', group: { id: 'g1' }, tiers: [] };
    const saved: Record<string, unknown>[] = [];
    const types = { findOne: async () => ({ ...stored }) };
    const m = { save: async (x: Record<string, unknown>) => saved.push({ ...x }), getRepository: () => types };
    const service = new ServiceCatalogService(
      { findOne: async () => ({ id: 'g2' }) } as never,
      types as never,
      {} as never,
      {} as never,
      { transaction: (fn: (x: unknown) => unknown) => fn(m) } as never,
    );
    await service.updateType('t1', { groupId: 'g2' });
    expect(saved[0].groupId).toBe('g2');
    expect(saved[0].group).toBeUndefined();
  });
});

describe('ServiceCatalogService.seedDefaults', () => {
  const run = async (countInLock: number) => {
    const log: string[] = [];
    const m = {
      query: async () => log.push('kilit'),
      count: async () => (log.push('sayım'), countInLock),
      create: (_: unknown, x: object) => ({ ...x }),
      save: async (x: unknown) => (log.push('yaz'), Array.isArray(x) ? x : Object.assign(x as object, { id: 'x' })),
    };
    const service = new ServiceCatalogService(
      { count: async () => 0 } as never, {} as never, {} as never, {} as never,
      { transaction: (fn: (x: unknown) => unknown) => fn(m) } as never,
    );
    await ShopContext.forShop('cfb551da-5b7d-46cc-8276-6299624dd0a7', () => service.seedDefaults());
    return log;
  };

  it('ilk açılışta aynı anda gelen ikinci istek örnek kataloğu yeniden yazmaz', async () => {
    expect(await run(3)).toEqual(['kilit', 'sayım']);
    const first = await run(0);
    expect(first.slice(0, 3)).toEqual(['kilit', 'sayım', 'yaz']);
  });
});
