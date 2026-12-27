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
