import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { ShopContext } from '../../common/shop/shop-context';
import { LicenseService } from './license.service';

export const LICENSE_EXEMPT_KEY = 'license:exempt';

/** Lisans salt okunurken de çalışması gereken yazma ucu (lisans anahtarını girmek, çıkış gibi). */
export const LicenseExempt = () => SetMetadata(LICENSE_EXEMPT_KEY, true);

/**
 * Lisans süresi dolmuş ya da zorunlu lisans yoksa kurulum SALT OKUNUR olur: yazma istekleri 403 döner,
 * okuma sürer; veri silinmez. Muaf: herkese açık uçlar (giriş/yenileme/çıkış; kayıt ayrıca işletme
 * sayısına takılır), @LicenseExempt uçlar ve yerel sunucudan aktarılan işlemler (kuyruktaki iş kaybolmasın).
 */
@Injectable()
export class LicenseGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly license: LicenseService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const req = context.switchToHttp().getRequest<{ method: string }>();
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return true;
    if (!this.license.readOnly) return true;
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;
    if (this.reflector.getAllAndOverride<boolean>(LICENSE_EXEMPT_KEY, targets)) return true;
    if (ShopContext.current()?.sync?.replay) return true;
    throw new ForbiddenException({
      message:
        this.license.mode === 'restricted'
          ? 'Bu kurulumda geçerli lisans yok: sistem salt okunur. Verileriniz görüntülenebilir; lisans için sistem yöneticisiyle iletişime geçin.'
          : 'Kurulum lisansının süresi dolmuş: sistem salt okunur. Verileriniz görüntülenebilir; lisansı yenilemek için sistem yöneticisiyle iletişime geçin.',
      code: 'LICENSE_READ_ONLY',
    });
  }
}
