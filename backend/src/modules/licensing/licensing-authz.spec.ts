import { readdirSync, statSync } from 'fs';
import { join } from 'path';
import { ForbiddenException } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { UserRole } from '../../common/enums/user-role.enum';
import { RolesGuard } from '../../common/guards/roles.guard';
import { NO_SHOP_KEY } from '../../common/shop/shop-access.decorator';
import { PRIMARY_ONLY_KEY } from '../sync/sync.decorators';
import { IssuedLicensesController } from './issued-licenses.controller';
import { LicensingAdminController } from './licensing.controller';

/**
 * YETKİ TARAMASI (metadata): lisans ve limit YÖNETİM uçlarının hepsi yalnız sistem sahibine (OWNER) açık olmalı,
 * dükkâna bağlı olmamalı (@NoShop: X-Shop-Id ile işletme yöneticisi bağlamına sokulamasın) ve yalnız merkezde
 * çalışmalı (@PrimaryOnly). Yeni bir uç eklenip unutulursa bu test kırılır.
 */
const reflector = new Reflector();

function controllerFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return controllerFiles(full);
    return name.endsWith('.controller.ts') ? [full] : [];
  });
}

type Ctor = abstract new (...args: never[]) => object;
type Handler = (...args: never[]) => unknown;

interface Route {
  cls: Ctor;
  handler: Handler;
  name: string;
  path: string;
}

function routesOf(cls: Ctor): Route[] {
  const base = String(Reflect.getMetadata(PATH_METADATA, cls) ?? '');
  const out: Route[] = [];
  for (const key of Object.getOwnPropertyNames(cls.prototype)) {
    if (key === 'constructor') continue;
    const handler = (cls.prototype as Record<string, unknown>)[key] as Handler;
    if (typeof handler !== 'function' || Reflect.getMetadata(METHOD_METADATA, handler) === undefined) continue;
    const sub = String(Reflect.getMetadata(PATH_METADATA, handler) ?? '');
    out.push({ cls, handler, name: `${cls.name}.${key}`, path: `${base}/${sub}`.replace(/\/+/g, '/').replace(/\/$/, '') });
  }
  return out;
}

const meta = <T>(key: string, r: Route): T | undefined => reflector.getAllAndOverride<T>(key, [r.handler, r.cls]);

describe('lisans/limit yönetim uçları — yalnız sistem sahibi (metadata taraması)', () => {
  const adminRoutes = [...routesOf(LicensingAdminController), ...routesOf(IssuedLicensesController)];

  it('her yönetim ucu OWNER rolü ister, dükkâna bağlı değildir, yalnız merkezdedir ve herkese açık değildir', () => {
    expect(adminRoutes.length).toBeGreaterThanOrEqual(20);
    const bad: string[] = [];
    for (const r of adminRoutes) {
      const roles = meta<UserRole[]>(ROLES_KEY, r) ?? [];
      if (roles.length !== 1 || roles[0] !== UserRole.OWNER) bad.push(`${r.name}: rol`);
      if (!meta<boolean>(NO_SHOP_KEY, r)) bad.push(`${r.name}: @NoShop`);
      if (!meta<boolean>(PRIMARY_ONLY_KEY, r)) bad.push(`${r.name}: @PrimaryOnly`);
      if (meta<boolean>(IS_PUBLIC_KEY, r)) bad.push(`${r.name}: @Public`);
    }
    expect(bad).toEqual([]);
  });

  it('bütün uygulamada platform/lisans/limit/paket yönetim yolları OWNER ister (yeni uç unutulamaz)', () => {
    const sensitive = /(^|\/)platform\/(licenses?|limits|plans|branding)|\/businesses\/:id\/(limits|sessions)/;
    const seen: string[] = [];
    const bad: string[] = [];
    for (const file of controllerFiles(join(__dirname, '..'))) {
      const mod = require(file) as Record<string, unknown>;
      for (const exported of Object.values(mod)) {
        if (typeof exported !== 'function' || Reflect.getMetadata(PATH_METADATA, exported) === undefined) continue;
        for (const r of routesOf(exported as Ctor)) {
          if (!sensitive.test(r.path)) continue;
          seen.push(r.name);
          const roles = meta<UserRole[]>(ROLES_KEY, r) ?? [];
          if (!roles.includes(UserRole.OWNER) || roles.length !== 1) bad.push(`${r.name} (${r.path})`);
          if (meta<boolean>(IS_PUBLIC_KEY, r)) bad.push(`${r.name} herkese açık`);
        }
      }
    }
    expect(seen.length).toBeGreaterThanOrEqual(20);
    expect(bad).toEqual([]);
  });

  it('RolesGuard: işletme yöneticisi/çalışan (role=employee) ve oturumsuz istek reddedilir, yalnız owner geçer', () => {
    const guard = new RolesGuard(reflector);
    const ctx = (r: Route, user: unknown) =>
      ({
        getHandler: () => r.handler,
        getClass: () => r.cls,
        switchToHttp: () => ({ getRequest: () => ({ user }) }),
      }) as never;
    for (const r of adminRoutes) {
      // İşletme yöneticisi de çalışan rolündedir (yöneticilik shop_members.is_admin'dedir): rol yetmez.
      expect(() => guard.canActivate(ctx(r, { id: 'u', role: UserRole.EMPLOYEE, isAdmin: true }))).toThrow(ForbiddenException);
      expect(() => guard.canActivate(ctx(r, { id: 'u', role: 'customer' }))).toThrow(ForbiddenException);
      expect(() => guard.canActivate(ctx(r, undefined))).toThrow(ForbiddenException);
      expect(guard.canActivate(ctx(r, { id: 'o', role: UserRole.OWNER }))).toBe(true);
    }
  });
});
