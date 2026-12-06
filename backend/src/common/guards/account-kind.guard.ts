import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ACCOUNT_KIND_KEY, AccountKindRule, isCustomerKind } from '../decorators/account-kind.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

export const CUSTOMER_FORBIDDEN = 'Müşteri hesabıyla bu işleme erişilemez.';
export const BUSINESS_FORBIDDEN = 'Bu bölüm yalnız müşteri hesapları içindir.';

/**
 * Global hesap türü koruması (JWT ve istek sınırından sonra, rol ve dükkân korumasından ÖNCE).
 *
 * Müşteri hesabı (users.kind = 'customer') YALNIZ açıkça işaretlenmiş rotalara girer
 * (@CustomerAccountOnly / @AnyAccountKind). İşaretsiz her rota — dükkân uçları, dükkânsız (@NoShop)
 * yönetim uçları, rehber, bildirimler ... — müşteri jetonuyla 403 döner. Böylece ileride eklenen ve
 * işaretlenmeyi unutulan bir işletme ucu müşteriye kendiliğinden kapalı kalır (varsayılan: ret).
 *
 * Tersine, @CustomerAccountOnly rotalara işletme hesabı (sistem sahibi dahil) giremez.
 * Oturumsuz (@Public) rotalar bu korumanın dışındadır.
 */
@Injectable()
export class AccountKindGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  /** Bu rota, bu hesap türüne açık mı? (Test ve canlı tarama aynı kuralı kullanır.) */
  static allows(rule: AccountKindRule | undefined, kind: unknown): boolean {
    const effective: AccountKindRule = rule ?? 'business';
    if (effective === 'any') return true;
    return effective === (isCustomerKind(kind) ? 'customer' : 'business');
  }

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;
    const req = context.switchToHttp().getRequest<{ user?: { kind?: string } }>();
    // Oturum yoksa JwtAuthGuard zaten 401 vermiştir; burada yalnız türe bakılır.
    if (!req.user) return true;
    const rule = this.reflector.getAllAndOverride<AccountKindRule | undefined>(ACCOUNT_KIND_KEY, targets);
    if (AccountKindGuard.allows(rule, req.user.kind)) return true;
    throw new ForbiddenException(isCustomerKind(req.user.kind) ? CUSTOMER_FORBIDDEN : BUSINESS_FORBIDDEN);
  }
}
