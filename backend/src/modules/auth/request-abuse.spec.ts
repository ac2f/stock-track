import { ForbiddenException, HttpException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { CacheService } from '../../common/cache/cache.service';
import { NoDefaultRateLimit, RateLimit, RateLimitGuard } from '../../common/cache/rate-limit';
import { proxyList, trustProxy } from '../../common/http/trust-proxy';
import { NoShop } from '../../common/shop/shop-access.decorator';
import { ShopContext } from '../../common/shop/shop-context';
import { ShopAccessGuard } from '../shops/shop-access.guard';
import { AuthService } from './auth.service';
import { LOGIN_LIMITS, LoginLimitedException, LoginThrottle } from './login-throttle';
import * as bcrypt from 'bcrypt';

function memoryCache(): CacheService {
  const config = {
    get: (k: string) =>
      k === 'redis' ? { url: '', prefix: `t${Math.random().toString(36).slice(2, 8)}`, cacheEnabled: true, connectTimeoutMs: 200 } : undefined,
  } as unknown as ConfigService;
  return new CacheService(config);
}

describe('X-Forwarded-For yalnız vekillerden', () => {
  const trust = trustProxy(1, 'loopback,172.16.0.0/12');

  it("nginx'in Docker ağı ve bu makine vekildir; yerel ağdaki bir bilgisayar değildir", () => {
    expect(trust('172.18.0.5', 0)).toBe(true);
    expect(trust('::ffff:172.18.0.5', 0)).toBe(true);
    expect(trust('127.0.0.1', 0)).toBe(true);
    expect(trust('::1', 0)).toBe(true);
    // 3000 portuna doğrudan bağlanan: başlığı ne yazarsa yazsın kendi adresi sayılır
    expect(trust('192.168.1.40', 0)).toBe(false);
    expect(trust('10.0.0.8', 0)).toBe(false);
    expect(trust('203.0.113.9', 0)).toBe(false);
  });

  it('en çok TRUST_PROXY_HOPS adım; 0 → hiç inanılmaz', () => {
    expect(trust('172.18.0.5', 1)).toBe(false);
    expect(trustProxy(2, 'loopback,172.16.0.0/12')('172.18.0.5', 1)).toBe(true);
    expect(trustProxy(0, 'loopback')('127.0.0.1', 0)).toBe(false);
  });

  it('adres listesi: adlar, tek adres, alt ağ; geçersiz girdi açılışı durdurur', () => {
    const t = trustProxy(1, 'uniquelocal, 203.0.113.7');
    expect(t('192.168.1.40', 0)).toBe(true);
    expect(t('203.0.113.7', 0)).toBe(true);
    expect(t('203.0.113.8', 0)).toBe(false);
    expect(() => proxyList('nginx')).toThrow(/TRUST_PROXY_FROM/);
    expect(() => proxyList('10.0.0.0/33')).toThrow(/TRUST_PROXY_FROM/);
    expect(() => proxyList('10.0.0.0/x')).toThrow(/TRUST_PROXY_FROM/);
  });
});

describe('giriş denemesi sınırı (yalnız başarısız denemeler)', () => {
  async function authWith(cache: CacheService, password = 'Dogru123!') {
    const hash = await bcrypt.hash(password, 4);
    const user = { id: 'u1', email: 'kurban@x.local', fullName: 'K', role: 'employee', isActive: true, passwordHash: hash };
    const users = { findByEmailWithPassword: jest.fn(async (e: string) => (e.toLowerCase() === user.email ? user : null)) };
    const jwt = { signAsync: jest.fn(async () => 'token') };
    const config = { get: () => ({ accessSecret: 'a', refreshSecret: 'r', accessExpiresIn: '15m', refreshExpiresIn: '7d' }) };
    const sessions = { open: jest.fn(async () => ({ id: 's1' })) };
    const identity = { isNewDevice: jest.fn(async () => false), notifyNewDevice: jest.fn() };
    const twoFactor = { isEnabled: jest.fn(async () => false) };
    return new AuthService(
      users as never, jwt as never, config as never, new LoginThrottle(cache), sessions as never,
      identity as never, twoFactor as never, { record: jest.fn() } as never, {} as never,
    );
  }

  it('başkasının hatalı denemeleri kullanıcıyı kendi adresinden kilitlemez', async () => {
    const auth = await authWith(memoryCache());
    for (let i = 0; i < 30; i++) {
      await expect(auth.login({ email: 'kurban@x.local', password: `tahmin-${i}` }, '198.51.100.7')).rejects.toBeInstanceOf(
        i < LOGIN_LIMITS.accountIp ? UnauthorizedException : LoginLimitedException,
      );
    }
    await expect(auth.login({ email: 'kurban@x.local', password: 'Dogru123!' }, '192.0.2.10')).resolves.toMatchObject({
      accessToken: 'token',
    });
  });

  it('tek adresten bir hesaba 10 hatalı denemeden sonra doğru parola da denenmez (429)', async () => {
    const auth = await authWith(memoryCache());
    for (let i = 0; i < LOGIN_LIMITS.accountIp; i++) {
      await expect(auth.login({ email: 'KURBAN@x.local ', password: `x${i}xxxx` }, '198.51.100.7')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    }
    const err = await auth.login({ email: 'kurban@x.local', password: 'Dogru123!' }, '198.51.100.7').catch((e) => e);
    expect(err).toBeInstanceOf(LoginLimitedException);
    expect((err as HttpException).getStatus()).toBe(429);
    expect((err as LoginLimitedException).retryAfter).toBeGreaterThan(0);
  });

  it('aynı anda gelen denemeler sınırı birlikte geçemez', async () => {
    const auth = await authWith(memoryCache());
    const errs = await Promise.all(
      Array.from({ length: 40 }, (_, i) => auth.login({ email: 'kurban@x.local', password: `tahmin-${i}` }, '198.51.100.7').catch((e) => e)),
    );
    expect(errs.filter((e) => e instanceof LoginLimitedException)).toHaveLength(40 - LOGIN_LIMITS.accountIp);
  });

  it('başarılı girişler sayılmaz', async () => {
    const auth = await authWith(memoryCache());
    for (let i = 0; i < LOGIN_LIMITS.accountIp + 5; i++) {
      await expect(auth.login({ email: 'kurban@x.local', password: 'Dogru123!' }, '198.51.100.7')).resolves.toBeTruthy();
    }
  });

  it('parola püskürtme: tek adresten bütün hesaplara 100 hatalı deneme', async () => {
    const auth = await authWith(memoryCache());
    for (let i = 0; i < LOGIN_LIMITS.ip; i++) {
      await expect(auth.login({ email: `kimse${i}@x.local`, password: 'Parola1!' }, '198.51.100.9')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    }
    await expect(auth.login({ email: 'baska@x.local', password: 'Parola1!' }, '198.51.100.9')).rejects.toBeInstanceOf(
      LoginLimitedException,
    );
  }, 60_000); // (her olmayan hesapta da bir bcrypt karşılaştırması yapılır)
});

describe('genel istek sınırı', () => {
  class Api {
    plain() {}
    @RateLimit({ name: 'ozel', by: 'ip', limit: 2, windowSeconds: 60 })
    limited() {}
  }
  @NoDefaultRateLimit()
  class Sync {
    pull() {}
  }

  const ctx = (cls: object, handler: unknown, req: Record<string, unknown>) =>
    ({
      getType: () => 'http',
      getHandler: () => handler,
      getClass: () => cls,
      switchToHttp: () => ({ getRequest: () => req, getResponse: () => ({ setHeader: () => undefined }) }),
    }) as never;
  const guard = (perUser: number, perIp: number) =>
    new RateLimitGuard(new Reflector(), memoryCache(), {
      get: (k: string) => ({ RATE_LIMIT_USER_PER_MINUTE: perUser, RATE_LIMIT_IP_PER_MINUTE: perIp })[k],
    } as unknown as ConfigService);

  it('oturumlu kullanıcı başına ve oturumsuz adres başına dakikalık sınır', async () => {
    const g = guard(3, 2);
    const user = { ip: '1.1.1.1', user: { id: 'u1' } };
    for (let i = 0; i < 3; i++) await expect(g.canActivate(ctx(Api, Api.prototype.plain, user))).resolves.toBe(true);
    await expect(g.canActivate(ctx(Api, Api.prototype.plain, user))).rejects.toThrow(HttpException);
    // başka kullanıcı aynı adresten etkilenmez
    await expect(g.canActivate(ctx(Api, Api.prototype.plain, { ip: '1.1.1.1', user: { id: 'u2' } }))).resolves.toBe(true);
    const anon = { ip: '2.2.2.2' };
    for (let i = 0; i < 2; i++) await expect(g.canActivate(ctx(Api, Api.prototype.plain, anon))).resolves.toBe(true);
    await expect(g.canActivate(ctx(Api, Api.prototype.plain, anon))).rejects.toThrow(HttpException);
  });

  it('uç kendi sınırını da korur; eşitleme ve iç yeniden oynatma genel sınırın dışında; 0 → kapalı', async () => {
    const g = guard(1000, 1000);
    const req = { ip: '3.3.3.3' };
    await g.canActivate(ctx(Api, Api.prototype.limited, req));
    await g.canActivate(ctx(Api, Api.prototype.limited, req));
    await expect(g.canActivate(ctx(Api, Api.prototype.limited, req))).rejects.toThrow(HttpException);

    const tight = guard(1, 1);
    for (let i = 0; i < 5; i++) await expect(tight.canActivate(ctx(Sync, Sync.prototype.pull, { ip: '4.4.4.4' }))).resolves.toBe(true);
    await ShopContext.run({ sync: { replay: { replicaId: 'r', actor: 'user', clientIds: {}, docNos: {} } } }, async () => {
      for (let i = 0; i < 5; i++) {
        await expect(tight.canActivate(ctx(Api, Api.prototype.plain, { ip: '127.0.0.1', user: { id: 'u9' } }))).resolves.toBe(true);
      }
    });
    const off = guard(0, 0);
    for (let i = 0; i < 5; i++) await expect(off.canActivate(ctx(Api, Api.prototype.plain, { ip: '5.5.5.5' }))).resolves.toBe(true);
  });

  it("işletme başına sınır: bütün çalışanlar birlikte sayılır (X-Shop-Id)", async () => {
    class Net {
      @RateLimit({ name: 'gunluk', by: 'shop', limit: 2, windowSeconds: 86_400 })
      lookup() {}
    }
    const g = guard(0, 0);
    const shop = '00000000-0000-4000-8000-0000000000aa';
    const req = (u: string) => ({ ip: '6.6.6.6', user: { id: u }, headers: { 'x-shop-id': shop } });
    await g.canActivate(ctx(Net, Net.prototype.lookup, req('a')));
    await g.canActivate(ctx(Net, Net.prototype.lookup, req('b')));
    await expect(g.canActivate(ctx(Net, Net.prototype.lookup, req('c')))).rejects.toThrow(HttpException);
    await expect(
      g.canActivate(ctx(Net, Net.prototype.lookup, { ...req('c'), headers: { 'x-shop-id': '00000000-0000-4000-8000-0000000000bb' } })),
    ).resolves.toBe(true);
  });
});

describe('yerel sunucudan aktarılan işlem dükkânsız uca gidemez', () => {
  @NoShop()
  class Platform {
    patchBusiness() {}
  }
  const ctx = (req: Record<string, unknown>) =>
    ({
      getType: () => 'http',
      getHandler: () => Platform.prototype.patchBusiness,
      getClass: () => Platform,
      switchToHttp: () => ({ getRequest: () => req }),
    }) as never;
  const guard = new ShopAccessGuard(new Reflector(), {} as never);

  it('kullanıcı adına aktarılan işlem 403; doğrudan gelen istek (oturumla) geçer', async () => {
    const req = { method: 'PATCH', headers: {}, user: { id: 'owner', role: 'owner' } };
    await ShopContext.run({ sync: { replay: { replicaId: 'r', actor: 'user', clientIds: {}, docNos: {} } } }, async () => {
      await expect(guard.canActivate(ctx(req))).rejects.toThrow(ForbiddenException);
    });
    await ShopContext.run({}, async () => {
      await expect(guard.canActivate(ctx(req))).resolves.toBe(true);
    });
  });
});
