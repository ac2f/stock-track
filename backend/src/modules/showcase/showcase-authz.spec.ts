import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import { METHOD_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { RATE_LIMIT_KEY } from '../../common/cache/rate-limit';
import { ACCOUNT_KIND_KEY } from '../../common/decorators/account-kind.decorator';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/user-role.enum';
import { ANY_SHOP_MEMBER_KEY, NO_SHOP_KEY } from '../../common/shop/shop-access.decorator';
import { PRIMARY_ONLY_KEY } from '../sync/sync.decorators';
import { CustomerReviewsController } from './customer-reviews.controller';
import { PublicQuoteRequestController } from './public-quote-request.controller';
import { PublicShowcaseController } from './public-showcase.controller';
import { ShowcaseAdminController } from './showcase-admin.controller';
import { ShowcaseController } from './showcase.controller';

/**
 * YETKİ TARAMASI: vitrin uçlarının erişim sınıfları (metadata) ve işletme yönetim uçlarında "yalnız işletme yöneticisi"
 * kuralı. Yeni bir uç eklenip yetkisi unutulursa bu test kırılır.
 */
const reflector = new Reflector();
type Ctor = abstract new (...args: never[]) => object;
type Handler = (...args: never[]) => unknown;

function routes(cls: Ctor): { name: string; key: string; handler: Handler }[] {
  const out: { name: string; key: string; handler: Handler }[] = [];
  for (const key of Object.getOwnPropertyNames(cls.prototype)) {
    const handler = (cls.prototype as Record<string, unknown>)[key] as Handler;
    if (key === 'constructor' || typeof handler !== 'function' || Reflect.getMetadata(METHOD_METADATA, handler) === undefined) continue;
    out.push({ name: `${cls.name}.${key}`, key, handler });
  }
  return out;
}
const meta = <T>(key: string, cls: Ctor, handler: Handler) => reflector.getAllAndOverride<T>(key, [handler, cls]);

describe('vitrin uçları — erişim sınıfları', () => {
  it('herkese açık uçlar @Public, hız sınırlı ve yalnız GET', () => {
    const rs = routes(PublicShowcaseController);
    expect(rs.length).toBeGreaterThanOrEqual(8);
    for (const r of rs) {
      expect(meta<boolean>(IS_PUBLIC_KEY, PublicShowcaseController, r.handler)).toBe(true);
      expect(meta<unknown[]>(RATE_LIMIT_KEY, PublicShowcaseController, r.handler)?.length).toBeGreaterThan(0);
      expect(Reflect.getMetadata(METHOD_METADATA, r.handler)).toBe(0); // RequestMethod.GET
    }
  });

  it('vitrindeki tek yazma ucu teklif isteğidir: @Public, yalnız merkez, adres başına iki sınır', () => {
    const rs = routes(PublicQuoteRequestController);
    expect(rs.map((r) => r.key)).toEqual(['create']);
    expect(meta<boolean>(IS_PUBLIC_KEY, PublicQuoteRequestController, rs[0].handler)).toBe(true);
    expect(meta<boolean>(PRIMARY_ONLY_KEY, PublicQuoteRequestController, rs[0].handler)).toBe(true);
    expect(meta<{ by: string }[]>(RATE_LIMIT_KEY, PublicQuoteRequestController, rs[0].handler)!.map((x) => x.by)).toEqual(['ip', 'ip']);
  });

  it('işletme vitrin uçları: dükkân üyeliği, yalnız merkez, herkese açık değil, müşteri jetonuna kapalı', () => {
    for (const r of routes(ShowcaseController)) {
      expect(meta<boolean>(ANY_SHOP_MEMBER_KEY, ShowcaseController, r.handler)).toBe(true);
      expect(meta<boolean>(PRIMARY_ONLY_KEY, ShowcaseController, r.handler)).toBe(true);
      expect(meta<boolean>(IS_PUBLIC_KEY, ShowcaseController, r.handler)).toBeFalsy();
      // @CustomerAccountOnly/@AnyAccountKind YOK → varsayılan 'business': müşteri hesabı 403.
      expect(meta(ACCOUNT_KIND_KEY, ShowcaseController, r.handler)).toBeUndefined();
    }
  });

  it('müşteri yorum uçları yalnız müşteri hesabına açık, dükkânsız ve merkezde', () => {
    const rs = routes(CustomerReviewsController);
    expect(rs).toHaveLength(4);
    for (const r of rs) {
      expect(meta(ACCOUNT_KIND_KEY, CustomerReviewsController, r.handler)).toBe('customer');
      expect(meta<boolean>(NO_SHOP_KEY, CustomerReviewsController, r.handler)).toBe(true);
      expect(meta<boolean>(PRIMARY_ONLY_KEY, CustomerReviewsController, r.handler)).toBe(true);
      expect(meta<boolean>(IS_PUBLIC_KEY, CustomerReviewsController, r.handler)).toBeFalsy();
    }
  });

  it('moderasyon uçları yalnız sistem sahibi (OWNER), dükkânsız ve merkezde', () => {
    const rs = routes(ShowcaseAdminController);
    expect(rs.length).toBeGreaterThanOrEqual(10);
    for (const r of rs) {
      expect(meta<UserRole[]>(ROLES_KEY, ShowcaseAdminController, r.handler)).toEqual([UserRole.OWNER]);
      expect(meta<boolean>(NO_SHOP_KEY, ShowcaseAdminController, r.handler)).toBe(true);
      expect(meta<boolean>(PRIMARY_ONLY_KEY, ShowcaseAdminController, r.handler)).toBe(true);
      expect(meta<boolean>(IS_PUBLIC_KEY, ShowcaseAdminController, r.handler)).toBeFalsy();
    }
  });
});

describe('işletme vitrin uçları — çalışan (yönetici olmayan) hiçbir uca giremez', () => {
  const calls: string[] = [];
  // Her hizmet yöntemi çağrılırsa kaydedilir: çalışan istekte hiçbiri çağrılmamalı.
  const spy = new Proxy({}, { get: (_t, p) => (...a: unknown[]) => (calls.push(String(p)), Promise.resolve(a)) });
  const controller = new ShowcaseController(spy as never, spy as never);
  const employee = { shopId: 's1', isAdmin: false, isOwner: false } as never;

  it.each(routes(ShowcaseController).map((r) => [r.name, r.key]))('%s → 403', async (_n, key) => {
    calls.length = 0;
    const call = () => (controller as unknown as Record<string, (...a: unknown[]) => unknown>)[key](employee, { id: 'u1' }, 'x', {});
    // Yöntem eşzamanlı ya da asenkron fırlatabilir.
    await expect(Promise.resolve().then(call)).rejects.toBeInstanceOf(ForbiddenException);
    expect(calls).toEqual([]);
  });

  it('yönetici geçer (hizmete ulaşılır)', async () => {
    calls.length = 0;
    await controller.profile({ shopId: 's1', isAdmin: true, isOwner: false } as never);
    expect(calls).toEqual(['view']);
  });
});
