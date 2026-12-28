import { BusinessesService } from '../platform/businesses.service';
import { syncBranches } from './branch-sync';

const ROOT = '33333333-3333-4333-8333-333333333333';

function setup(shop: Record<string, unknown>) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const m = {
    save: jest.fn(async (x: unknown) => x),
    getRepository: () => ({ update: jest.fn(async () => undefined) }),
    query: jest.fn(async (sql: string, params: unknown[]) => {
      calls.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
      return [];
    }),
  };
  const ds = { transaction: (cb: (x: unknown) => unknown) => cb(m) };
  const repo = {
    findOne: async () => ({ id: ROOT, status: 'active', isActive: true, plan: 'standard', features: {}, ...shop }),
    save: jest.fn(async (x: unknown) => x),
  };
  const plans = { byKey: async (key: string) => ({ key, features: { corel: true }, durationDays: 30 }) };
  const svc = new BusinessesService(repo as never, ds as never, { get: async () => ({ trialDays: 0 }) } as never, plans as never);
  jest.spyOn(svc, 'get').mockResolvedValue({} as never);
  const branch = () => calls.filter((c) => /^UPDATE shops .* WHERE parent_shop_id = \$1/.test(c.sql));
  return { svc, branch, m };
}

describe('şubeler ana işletmenin kiralamasını izler', () => {
  it('süre uzatılınca şubelerin bitişi de ana işletmeninkine eşitlenir', async () => {
    const { svc, branch } = setup({ subscriptionUntil: '2099-01-01' });
    await svc.update(ROOT, { extendDays: 30 } as never);
    expect(branch()).toHaveLength(1);
    expect(branch()[0].sql).toContain('subscription_until = $2::date');
    expect(branch()[0].params).toEqual([ROOT, '2099-01-31']);
  });

  it('paket değişince paket, süre ve paketin özellikleri şubelere de yazılır', async () => {
    const { svc, branch } = setup({ subscriptionUntil: null });
    await svc.update(ROOT, { plan: 'pro' } as never);
    expect(branch()).toHaveLength(1);
    expect(branch()[0].params).toContain('pro');
    expect(branch()[0].params).toContain(JSON.stringify({ corel: true }));
    expect(branch()[0].sql).toContain('subscription_until');
  });

  it('askıya alma yalnız ana işletmeyle aynı durumdaki şubelere geçer', async () => {
    const { svc, branch } = setup({});
    await svc.update(ROOT, { status: 'suspended' } as never);
    expect(branch()).toHaveLength(1);
    expect(branch()[0].sql).toContain('CASE WHEN status = $2 THEN $3 ELSE status END');
    expect(branch()[0].params).toEqual([ROOT, 'active', 'suspended']);
  });

  it('şubeyi ilgilendirmeyen değişiklikte (not) ve boş yamada şubelere dokunulmaz', async () => {
    const { svc, branch, m } = setup({});
    await svc.update(ROOT, { adminNote: 'x', directoryVisible: true } as never);
    await syncBranches(m as never, ROOT, {});
    expect(branch()).toHaveLength(0);
  });
});
