import { ConfigService } from '@nestjs/config';
import { HttpException } from '@nestjs/common';
import { DEFAULT_LIMITS, LIMIT_KEYS, limitReachedMessage, OPTIONAL_LICENSE_LIMIT_KEYS, readOverride, resolveLimits } from '../../common/licensing/limits';
import { SHOWCASE_FEATURED_SQL } from '../../common/licensing/usage-sql';
import { businessPayloadProblem } from './business-license-codec';
import { LimitsService, ShowcaseLimitException } from './limits.service';

const ROOT = '33333333-3333-4333-8333-333333333333';
const BRANCH = '55555555-5555-4555-8555-555555555555';

function fake(opts: { usedByShop: Record<string, number>; plan?: Record<string, number | null>; override?: object }) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const query = jest.fn(async (raw: string, params: unknown[] = []) => {
    const sql = raw.replace(/\s+/g, ' ').trim();
    calls.push({ sql, params });
    if (/FOR UPDATE/.test(sql) && !/shop_showcase_items/.test(sql)) return [];
    if (/FROM shops WHERE id = \$1 AND deleted_at IS NULL/.test(sql)) {
      // Şube (BRANCH) ana dükkâna (ROOT) bağlıdır.
      const id = params[0];
      return [{ id, name: 'T', plan: 'standard', limits: opts.override ?? {}, parent_shop_id: id === BRANCH ? ROOT : null }];
    }
    if (/FROM plans/.test(sql)) return [{ max_branches: 1, max_employees: 1, max_devices: 2, max_stock_items: 50, max_pending_quotes: 2, max_customers: 50, max_showcase_featured: 1, ...opts.plan }];
    if (/FROM shop_showcase_items t WHERE t\.shop_id = \$1/.test(sql)) return [{ n: String(opts.usedByShop[params[0] as string] ?? 0) }];
    throw new Error(`beklenmeyen sorgu: ${sql}`);
  });
  return { query, calls };
}
const svc = (q: ReturnType<typeof fake>, replica = false) =>
  new LimitsService(q as never, { get: () => ({ role: replica ? 'replica' : 'primary' }) } as unknown as ConfigService);

describe('vitrin öne çıkarma limiti (showcaseFeatured)', () => {
  it('varsayılan şube başına 1; anahtar limit listesinde, lisans için isteğe bağlı', () => {
    expect(DEFAULT_LIMITS.showcaseFeatured).toBe(1);
    expect(LIMIT_KEYS).toContain('showcaseFeatured');
    expect(OPTIONAL_LICENSE_LIMIT_KEYS).toContain('showcaseFeatured');
    expect(SHOWCASE_FEATURED_SQL.where).toContain('is_active');
    expect(SHOWCASE_FEATURED_SQL.where).toContain('ends_at');
    expect(SHOWCASE_FEATURED_SQL.where).toContain('deleted_at IS NULL');
  });

  it('hak varken geçer, dolunca 409 SHOWCASE_LIMIT (Türkçe ileti, kullanım/limit ayrıntısıyla)', async () => {
    const m = fake({ usedByShop: { [ROOT]: 0 } });
    await expect(svc(m).assertShowcaseSlot(m as never, ROOT)).resolves.toBeUndefined();
    const full = fake({ usedByShop: { [ROOT]: 1 } });
    const err = await svc(full).assertShowcaseSlot(full as never, ROOT).catch((e) => e);
    expect(err).toBeInstanceOf(ShowcaseLimitException);
    const ex = err as HttpException;
    expect(ex.getStatus()).toBe(409);
    expect(ex.getResponse()).toMatchObject({ code: 'SHOWCASE_LIMIT', details: { key: 'showcaseFeatured', limit: 1, used: 1 } });
    expect((ex.getResponse() as { message: string }).message).toContain('1/1');
  });

  it('limit ŞUBE BAŞINADIR: ana dükkân doluyken şubenin kendi hakkı serbest; sayım yalnız o dükkânındır', async () => {
    const q = fake({ usedByShop: { [ROOT]: 1, [BRANCH]: 0 } });
    await expect(svc(q).assertShowcaseSlot(q as never, BRANCH)).resolves.toBeUndefined();
    const count = q.calls.find((c) => /FROM shop_showcase_items t WHERE t\.shop_id = \$1/.test(c.sql))!;
    expect(count.params[0]).toBe(BRANCH);
    const q2 = fake({ usedByShop: { [BRANCH]: 1 } });
    await expect(svc(q2).assertShowcaseSlot(q2 as never, BRANCH)).rejects.toBeInstanceOf(ShowcaseLimitException);
  });

  it('limit işletme (ana dükkân) satırının paketinden/özel değerinden okunur: özel 3 → ikincisi geçer; null → sınırsız; 0 → hiç', async () => {
    const three = fake({ usedByShop: { [ROOT]: 2 }, override: { showcaseFeatured: 3 } });
    await expect(svc(three).assertShowcaseSlot(three as never, ROOT)).resolves.toBeUndefined();
    const unlimited = fake({ usedByShop: { [ROOT]: 99 }, override: { showcaseFeatured: null } });
    await expect(svc(unlimited).assertShowcaseSlot(unlimited as never, ROOT)).resolves.toBeUndefined();
    const zero = fake({ usedByShop: {}, plan: { max_showcase_featured: 0 } });
    await expect(svc(zero).assertShowcaseSlot(zero as never, ROOT)).rejects.toBeInstanceOf(ShowcaseLimitException);
  });

  it('paket limiti (plans.max_showcase_featured) uygulanır', async () => {
    const q = fake({ usedByShop: { [ROOT]: 1 }, plan: { max_showcase_featured: 2 } });
    await expect(svc(q).assertShowcaseSlot(q as never, ROOT)).resolves.toBeUndefined();
  });

  it('düzenlenen öğenin kendisi sayılmaz (exceptItemId parametresi)', async () => {
    const q = fake({ usedByShop: { [ROOT]: 0 } });
    await svc(q).assertShowcaseSlot(q as never, ROOT, 'item-1');
    const count = q.calls.find((c) => /FROM shop_showcase_items t WHERE t\.shop_id = \$1/.test(c.sql))!;
    expect(count.sql).toContain('t.id <> $2::uuid');
    expect(count.params).toEqual([ROOT, 'item-1']);
  });

  it('ana dükkân satırı kilitlenir (eşzamanlı iki istek son hakkı alamaz); replikada denetlenmez', async () => {
    const q = fake({ usedByShop: {} });
    await svc(q).assertShowcaseSlot(q as never, ROOT);
    expect(q.calls.some((c) => /FOR UPDATE/.test(c.sql))).toBe(true);
    const rep = fake({ usedByShop: { [ROOT]: 5 } });
    await expect(svc(rep, true).assertShowcaseSlot(rep as never, ROOT)).resolves.toBeUndefined();
    expect(rep.query).not.toHaveBeenCalled();
  });

  it('usage/özet: işletme özel değeri yazılabilir ve okunabilir; eski lisans yükünde anahtar yoksa geçerli', () => {
    expect(readOverride({ showcaseFeatured: 4, bogus: 1 })).toEqual({ showcaseFeatured: 4 });
    expect(resolveLimits(null, { showcaseFeatured: null }).showcaseFeatured).toBeNull();
    expect(limitReachedMessage('showcaseFeatured', 1, 1)).toContain('öne çıkarma');
    const oldPayload = {
      v: 1, id: 'LB-1', version: 1, shopId: ROOT, licensee: 'X', issuedAt: '2026-01-01', expiresAt: '2027-01-01', plan: null, features: [],
      limits: { branches: 1, employees: 1, devices: 2, stockItems: 50, pendingQuotes: 2, customers: 50 },
    };
    expect(businessPayloadProblem(oldPayload)).toBeNull();
    expect(businessPayloadProblem({ ...oldPayload, limits: { ...oldPayload.limits, showcaseFeatured: 2 } })).toBeNull();
    expect(businessPayloadProblem({ ...oldPayload, limits: { ...oldPayload.limits, showcaseFeatured: -1 } })).toMatch(/showcaseFeatured/);
    // diğer anahtarlar hâlâ zorunlu
    expect(businessPayloadProblem({ ...oldPayload, limits: { branches: 1 } })).toMatch(/Limit geçersiz/);
  });
});
