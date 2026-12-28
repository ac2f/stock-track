import { ForbiddenException } from '@nestjs/common';
import { of, lastValueFrom } from 'rxjs';
import { AuditRequest } from './audit-request';
import { auditFromRoute, memberRouteShopId } from './audit-route';
import { AuditInterceptor } from './audit.interceptor';
import { AuditQueryService } from './audit-query.service';
import { AuditService } from './audit.service';
import { diff, REDACTED, sanitizeChanges } from './audit.sanitize';

function makeService(save: jest.Mock = jest.fn(() => Promise.resolve())) {
  const repo = { create: (x: unknown) => x, save };
  return { service: new AuditService(repo as never, {} as never), save };
}

const fakeReq = (over: Record<string, unknown> = {}) =>
  ({
    ip: '10.1.2.3',
    method: 'DELETE',
    originalUrl: '/api/v1/customers/abc?x=1',
    headers: { 'user-agent': 'jest' },
    user: { id: 'u1', fullName: 'Ayşe', role: 'employee' },
    shopAccess: { shopId: 'shop-1', isAdmin: true },
    ...over,
  }) as never;

describe('AuditService', () => {
  it('kullanıcı, dükkân, IP ve tarayıcıyı istek bağlamından yazar', async () => {
    const { service, save } = makeService();
    await AuditRequest.run({ req: fakeReq(), explicit: false }, () =>
      service.record({ action: 'delete', entity: 'customers', entityId: 'c1' }),
    );
    const row = save.mock.calls[0][0];
    expect(row).toMatchObject({
      userId: 'u1', userName: 'Ayşe', actorRole: 'admin', shopId: 'shop-1',
      ip: '10.1.2.3', userAgent: 'jest', action: 'delete', entity: 'customers', entityId: 'c1',
    });
  });

  it('parola ve jetonları kayda yazmaz', async () => {
    const { service, save } = makeService();
    await service.record({ action: 'login', entity: 'auth', changes: { email: 'a@b.c', password: 'x', nested: { apiKey: 'k' } } });
    const changes = save.mock.calls[0][0].changes as Record<string, unknown>;
    expect(changes.password).toBe(REDACTED);
    expect((changes.nested as Record<string, unknown>).apiKey).toBe(REDACTED);
    expect(changes.email).toBe('a@b.c');
  });

  it('kayıt yazılamazsa asıl işlemi bozmaz (fırlatmaz)', async () => {
    const { service } = makeService(jest.fn(() => Promise.reject(new Error('db yok'))));
    await expect(service.record({ action: 'x', entity: 'y' })).resolves.toBeUndefined();
  });

  it('açık kayıt yazılınca isteğin genel kaydı bastırılır', async () => {
    const { service } = makeService();
    const store = { req: fakeReq(), explicit: false };
    await AuditRequest.run(store, () => service.record({ action: 'a', entity: 'e' }));
    expect(store.explicit).toBe(true);
  });
});

describe('AuditInterceptor', () => {
  const ctx = (req: Record<string, unknown>) =>
    ({
      getType: () => 'http',
      switchToHttp: () => ({ getRequest: () => req, getResponse: () => ({ statusCode: 200 }) }),
    }) as never;

  it('başarılı yazma isteğine rotadan genel kayıt yazar; GET yazmaz', async () => {
    const record = jest.fn(() => Promise.resolve());
    const it = new AuditInterceptor({ record } as never);
    const req = { ...(fakeReq() as object), route: { path: '/api/v1/customers/:id' }, params: { id: 'c1' }, body: { name: 'x' }, path: '/' };
    await AuditRequest.run({ req: req as never, explicit: false }, () =>
      lastValueFrom(it.intercept(ctx(req), { handle: () => of(1) })),
    );
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ entity: 'customers', entityId: 'c1', action: 'delete' }));

    record.mockClear();
    const get = { ...req, method: 'GET' };
    await lastValueFrom(it.intercept(ctx(get), { handle: () => of(1) }));
    expect(record).not.toHaveBeenCalled();
  });

  it('oluşturmada yeni kaydın kimliğini (zarflı yanıttan da) alır', async () => {
    const record = jest.fn(() => Promise.resolve());
    const it = new AuditInterceptor({ record } as never);
    const req = { ...(fakeReq() as object), method: 'POST', route: { path: '/api/v1/customers' }, params: {}, body: { name: 'x' } };
    await AuditRequest.run({ req: req as never, explicit: false }, () =>
      lastValueFrom(it.intercept(ctx(req), { handle: () => of({ data: { id: 'yeni-1' } }) })),
    );
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ entity: 'customers', action: 'create', entityId: 'yeni-1' }));
  });

  it('çıkarılan çalışan kaydında işletme ve servisin yazdığı ad bulunur', async () => {
    const record = jest.fn(() => Promise.resolve());
    const it = new AuditInterceptor({ record } as never);
    const req = { ...(fakeReq() as object), route: { path: '/api/v1/shops/:id/members/:memberId' }, params: { id: 'S', memberId: 'M' }, body: {} };
    await AuditRequest.run({ req: req as never, explicit: false }, () => {
      AuditRequest.describe('Ayşe Usta');
      return lastValueFrom(it.intercept(ctx(req), { handle: () => of(undefined) }));
    });
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ entity: 'members', entityId: 'M', shopId: 'S', action: 'delete', summary: 'Ayşe Usta' }));
  });

  it('servis açık kayıt yazdıysa genel kayıt tekrarlanmaz', async () => {
    const record = jest.fn(() => Promise.resolve());
    const it = new AuditInterceptor({ record } as never);
    const req = { ...(fakeReq() as object), route: { path: '/api/v1/customers/:id' }, params: { id: 'c1' }, body: {} };
    await AuditRequest.run({ req: req as never, explicit: true }, () =>
      lastValueFrom(it.intercept(ctx(req), { handle: () => of(1) })),
    );
    expect(record).not.toHaveBeenCalled();
  });
});

describe('AuditQueryService (yetki)', () => {
  const qb = () => {
    const calls: [string, unknown][] = [];
    const b: Record<string, unknown> = {
      andWhere: (s: string, p: unknown) => (calls.push([s, p]), b),
      orderBy: () => b, addOrderBy: () => b, skip: () => b, take: () => b,
      getManyAndCount: () => Promise.resolve([[], 0]),
    };
    return { b, calls };
  };

  it('çalışan (yönetici değil) hareket geçmişini göremez', async () => {
    const svc = new AuditQueryService({ createQueryBuilder: () => qb().b } as never);
    await expect(svc.list({ isOwner: false, access: { shopId: 's1', isAdmin: false } }, {})).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('işletme yöneticisi yalnız kendi dükkânını görür (shopId filtresi yok sayılır)', async () => {
    const { b, calls } = qb();
    const svc = new AuditQueryService({ createQueryBuilder: () => b } as never);
    await svc.list({ isOwner: false, access: { shopId: 's1', isAdmin: true } }, { shopId: 'baska-dukkan' });
    expect(calls[0][1]).toEqual({ shopId: 's1' });
    expect(calls[0][0]).toContain('a.shop_id = :shopId');
    expect(calls.some(([, p]) => JSON.stringify(p).includes('baska-dukkan'))).toBe(false);
  });

  it('sistem sahibi hepsini görür, isterse dükkâna süzer', async () => {
    const all = qb();
    await new AuditQueryService({ createQueryBuilder: () => all.b } as never).list({ isOwner: true }, {});
    expect(all.calls.some(([s]) => s.includes('shop_id'))).toBe(false);
    const one = qb();
    await new AuditQueryService({ createQueryBuilder: () => one.b } as never).list({ isOwner: true }, { shopId: 'x' });
    expect(one.calls[0]).toEqual([expect.stringContaining('a.shop_id = :shopId'), { shopId: 'x' }]);
  });

  it('işletme, yalnız kendi ekibinin girişlerini görür; başarısız denemeler ve katılmadan önceki girişler görünmez', async () => {
    const { b, calls } = qb();
    await new AuditQueryService({ createQueryBuilder: () => b } as never).list({ isOwner: false, access: { shopId: 's1', isAdmin: true } }, {});
    const sql = calls[0][0].replace(/\s+/g, ' ');
    expect(sql).toMatch(/^\(a\.shop_id = :shopId OR /);
    expect(sql).toContain("a.shop_id IS NULL AND a.entity = 'auth' AND a.action = 'login'");
    expect(sql).toContain('sm.shop_id = :shopId AND sm.user_id = a.user_id AND sm.created_at <= a.created_at');
  });
});

describe('rota ve fark yardımcıları', () => {
  it('çalışan ekleme, yetki değiştirme ve çıkarma o işletmenin geçmişine yazılır; işletme kaydını değiştirme yazılmaz', () => {
    const shop = (method: string, path: string, p: Record<string, string>) => memberRouteShopId(auditFromRoute(method, `/api/v1/shops/${path}`, p));
    expect(shop('POST', ':id/members', { id: 'S' })).toBe('S');
    expect(shop('PATCH', ':id/members/:memberId', { id: 'S', memberId: 'M' })).toBe('S');
    expect(shop('PATCH', ':id/members/:memberId/account', { id: 'S', memberId: 'M' })).toBe('S');
    expect(shop('DELETE', ':id/members/:memberId', { id: 'S', memberId: 'M' })).toBe('S');
    // Gövdesinde sistem sahibinin gizli notu olabilir.
    expect(shop('PATCH', ':id', { id: 'S' })).toBeUndefined();
  });

  it('iç içe rotadan varlık, kimlik ve üst kaydı çıkarır', () => {
    expect(auditFromRoute('DELETE', '/api/v1/customers/:cid/payments/:pid', { cid: 'c', pid: 'p' })).toEqual({
      entity: 'payments', entityId: 'p', action: 'delete', parent: { entity: 'customers', id: 'c' },
    });
    expect(auditFromRoute('POST', '/api/v1/auth/login')).toMatchObject({ entity: 'auth', action: 'login' });
  });

  it('fark hassas alanı maskeler, değişmeyeni atlar', () => {
    expect(diff({ a: 1, passwordHash: 'x' }, { a: 2, passwordHash: 'y' })).toEqual({ a: [1, 2], passwordHash: [REDACTED, REDACTED] });
    expect(sanitizeChanges(null)).toBeNull();
  });
});
