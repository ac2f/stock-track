import { ForbiddenException } from '@nestjs/common';
import type { ShopAccessInfo } from '../shops/shop-access.service';
import { SHOP_MODULE_LABELS, type AccessLevel, type ShopModule } from '../../common/shop/shop-permissions';

/** Eke/provaya konu olan kayıt türü: URL'de `quotes` ya da `jobs`. */
export type ParentKind = 'quotes' | 'jobs';

/** Teklife bağlı işlem teklifler alanının, işe bağlı işlem iş kuyruğu alanının iznine tabidir. */
export const PARENT_MODULE: Record<ParentKind, ShopModule> = { quotes: 'quotes', jobs: 'processing' };

export function can(shop: ShopAccessInfo, module: ShopModule, level: AccessLevel): boolean {
  return shop.isOwner || !!shop.permissions[module]?.[level];
}

export function requireAccess(shop: ShopAccessInfo, module: ShopModule, level: AccessLevel): void {
  if (!can(shop, module, level)) {
    throw new ForbiddenException(
      `"${SHOP_MODULE_LABELS[module]}" alanında ${level === 'read' ? 'okuma' : 'yazma'} izniniz yok.`,
    );
  }
}

/** Sistem sahibi ya da işletme yöneticisi mi? */
export const isManager = (shop: ShopAccessInfo): boolean => shop.isOwner || shop.isAdmin;
