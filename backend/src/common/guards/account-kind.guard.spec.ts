import 'reflect-metadata';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { PATH_METADATA, METHOD_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { readdirSync, statSync } from 'fs';
import { join } from 'path';
import { ACCOUNT_KIND_KEY } from '../decorators/account-kind.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { AccountKindGuard, BUSINESS_FORBIDDEN, CUSTOMER_FORBIDDEN } from './account-kind.guard';

function ctx(handler: () => void, cls: new () => unknown, user?: { kind?: string }): ExecutionContext {
  return {
    getType: () => 'http',
    getHandler: () => handler,
    getClass: () => cls,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

/** src altındaki tüm *.controller.ts dosyalarını yükler. */
function controllerFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) controllerFiles(p, out);
    else if (name.endsWith('.controller.ts')) out.push(p);
  }
  return out;
}

describe('hesap türü koruması', () => {
  const guard = new AccountKindGuard(new Reflector());

  it('işaretsiz rota müşteriye KAPALI, işletme hesabına açık', () => {
    class C {
      h() {}
    }
    expect(() => guard.canActivate(ctx(C.prototype.h, C, { kind: 'customer' }))).toThrow(CUSTOMER_FORBIDDEN);
    expect(guard.canActivate(ctx(C.prototype.h, C, { kind: 'business' }))).toBe(true);
    // eski önbellek girdisinde tür yoksa işletme sayılır
    expect(guard.canActivate(ctx(C.prototype.h, C, {}))).toBe(true);
  });

  it('müşteri rotası işletme hesabına (sistem sahibi dahil) kapalı', () => {
    class C {
      h() {}
    }
    Reflect.defineMetadata(ACCOUNT_KIND_KEY, 'customer', C.prototype.h);
    expect(guard.canActivate(ctx(C.prototype.h, C, { kind: 'customer' }))).toBe(true);
    expect(() => guard.canActivate(ctx(C.prototype.h, C, { kind: 'business' }))).toThrow(BUSINESS_FORBIDDEN);
    expect(() => guard.canActivate(ctx(C.prototype.h, C, { kind: 'business' }))).toThrow(ForbiddenException);
  });

  it('@Public rota ve oturumsuz istek bu korumaya takılmaz', () => {
    class C {
      h() {}
    }
    Reflect.defineMetadata(IS_PUBLIC_KEY, true, C.prototype.h);
    expect(guard.canActivate(ctx(C.prototype.h, C, { kind: 'customer' }))).toBe(true);
    class D {
      h() {}
    }
    expect(guard.canActivate(ctx(D.prototype.h, D, undefined))).toBe(true);
  });

  it('TÜM uçlar taranır: müşteri jetonu yalnız müşteri paneli, /auth/me ve herkese açık uçlara girer', () => {
    const reflector = new Reflector();
    const allowed: string[] = [];
    let scanned = 0;
    for (const file of controllerFiles(join(__dirname, '..', '..'))) {
      const mod = require(file) as Record<string, unknown>;
      for (const cls of Object.values(mod)) {
        if (typeof cls !== 'function' || Reflect.getMetadata(PATH_METADATA, cls) === undefined) continue;
        const proto = (cls as { prototype: Record<string, unknown> }).prototype;
        for (const key of Object.getOwnPropertyNames(proto)) {
          const handler = proto[key];
          if (key === 'constructor' || typeof handler !== 'function') continue;
          if (Reflect.getMetadata(METHOD_METADATA, handler) === undefined) continue;
          scanned++;
          const isPublic = reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [handler, cls]);
          if (isPublic) continue;
          const rule = reflector.getAllAndOverride<'business' | 'customer' | 'any'>(ACCOUNT_KIND_KEY, [handler, cls]);
          if (AccountKindGuard.allows(rule, 'customer')) allowed.push(`${(cls as { name: string }).name}.${key}`);
        }
      }
    }
    expect(scanned).toBeGreaterThan(150);
    const outsidePanel = allowed.filter((a) => !a.startsWith('CustomerPanelController.'));
    // Vitrin yorum uçları da yalnız müşteri hesabına açık ayrı bir controller'dır (işletme hesabı 403 alır).
    const reviewEndpoints = outsidePanel.filter((a) => a.startsWith('CustomerReviewsController.'));
    expect(reviewEndpoints.sort()).toEqual(
      ['CustomerReviewsController.mine', 'CustomerReviewsController.write', 'CustomerReviewsController.remove', 'CustomerReviewsController.report'].sort(),
    );
    // Bilinçli istisnalar: oturum bilgisi, kişinin kendi yasal onayları / KVKK verisi ve kendi hesap güvenliği
    // (şifre değiştirme, e-posta doğrulamayı yeniden gönderme, iki adımlı doğrulama; her iki hesap türü).
    // Sistem sahibi uçları (PlatformSecurityController) ve Cihazlarım burada YOK: müşteri jetonuna kapalı.
    expect(outsidePanel.filter((a) => !a.startsWith('CustomerReviewsController.')).sort()).toEqual(
      [
        'AuthController.me',
        'IdentityController.security',
        'IdentityController.changePassword',
        'IdentityController.resend',
        'IdentityController.setup',
        'IdentityController.enable',
        'IdentityController.disable',
        'IdentityController.recovery',
        'LegalController.accept',
        'LegalController.consent',
        'LegalController.exportMine',
        'LegalController.status',
      ].sort(),
    );
    expect(allowed.length).toBeGreaterThan(20);
  });

  it('müşteri paneli uçları dükkân seçimi istemez ve işletme hesabına kapalıdır', () => {
    const { CustomerPanelController } = require('../../modules/customer-accounts/controllers/customer-panel.controller');
    expect(Reflect.getMetadata(ACCOUNT_KIND_KEY, CustomerPanelController)).toBe('customer');
    expect(AccountKindGuard.allows('customer', 'business')).toBe(false);
  });
});
