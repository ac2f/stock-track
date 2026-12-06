import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  Optional,
  SetMetadata,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ShopContext } from '../shop/shop-context';
import { Reflector } from '@nestjs/core';
import { CacheService } from './cache.service';

export const RATE_LIMIT_KEY = 'rateLimit';

/** `X-Shop-Id` başlığındaki dükkân (geçerli bir kimlik değilse yok: dükkânı guard sonra doğrular). */
function shopOf(header: string | string[] | undefined): string | undefined {
  const v = (Array.isArray(header) ? header[0] : header)?.trim().toLowerCase();
  return v && /^[0-9a-f-]{36}$/.test(v) ? v : undefined;
}

export interface RateLimitOptions {
  /** Pencere başına izin verilen en çok istek. */
  limit: number;
  windowSeconds: number;
  /**
   * Sayacın kimliği: istemci IP'si (varsayılan), oturumdaki kullanıcı, seçili dükkân (`X-Shop-Id`; bütün
   * çalışanları birlikte sayar — yeni kullanıcı açarak aşılamaz) ya da hiçbiri (yalnız bodyField).
   */
  by?: 'ip' | 'user' | 'shop' | 'none';
  /** Gövdedeki bu alanı da anahtara kat (ör. giriş denemesinde e-posta). */
  bodyField?: string;
  /** Aynı sınırı paylaşan uç noktalar için ortak ad (varsayılan: sınıf.yöntem). */
  name?: string;
  message?: string;
}

/**
 * Uç noktaya bir ya da birkaç istek sınırı koyar (Redis'te paylaşılır, yoksa
 * süreç içi). Hepsi sağlanmalıdır; biri aşılırsa 429 döner.
 */
export const RateLimit = (...rules: RateLimitOptions[]) => SetMetadata(RATE_LIMIT_KEY, rules);

export const NO_DEFAULT_RATE_LIMIT_KEY = 'rateLimit:noDefault';

/**
 * Genel istek sınırının dışında tutulan uç / controller (merkez–yerel sunucu eşitlemesi: ilk yüklemede
 * art arda yüzlerce sayfa çeker; kendi anahtarıyla korunur).
 */
export const NoDefaultRateLimit = () => SetMetadata(NO_DEFAULT_RATE_LIMIT_KEY, true);

/** Genel sınır (dakikada; 0 = kapalı): oturumlu kullanıcı başına ve oturumsuz istemci adresi başına. */
export interface DefaultRateLimits {
  perUser: number;
  perIp: number;
}

/**
 * `@RateLimit` işaretli uç noktalar için sabit pencereli sınır; ayrıca her uçta genel bir sınır (oturumlu
 * kullanıcı başına dakikada 1200, oturumsuz adres başına 600 istek: tek bir hesap ya da adres API'yi istek
 * seline boğamasın). Aşılırsa 429 ve `Retry-After` döner. Sayaç Redis'te olduğundan birden çok API kopyası
 * aynı sınırı paylaşır.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly defaults: DefaultRateLimits;

  constructor(
    private readonly reflector: Reflector,
    private readonly cache: CacheService,
    @Optional() config?: ConfigService,
  ) {
    const num = (key: string, fallback: number) => {
      const v = Number(config?.get<string | number>(key) ?? fallback);
      return Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback;
    };
    this.defaults = {
      perUser: num('RATE_LIMIT_USER_PER_MINUTE', 1200),
      perIp: num('RATE_LIMIT_IP_PER_MINUTE', 600),
    };
  }

  /** Bu isteğe genel sınır (yoksa null): eşitleme uçları ve merkezin iç yeniden oynatması hariç. */
  private defaultRule(context: ExecutionContext, user: unknown): RateLimitOptions | null {
    const skip = this.reflector.getAllAndOverride<boolean>(NO_DEFAULT_RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skip || ShopContext.current()?.sync?.replay) return null;
    if (user) {
      return this.defaults.perUser > 0
        ? { name: 'api-user', by: 'user', limit: this.defaults.perUser, windowSeconds: 60, message: 'Çok sık istek gönderildi. Bir dakika sonra tekrar deneyin.' }
        : null;
    }
    return this.defaults.perIp > 0
      ? { name: 'api-ip', by: 'ip', limit: this.defaults.perIp, windowSeconds: 60, message: 'Çok sık istek gönderildi. Bir dakika sonra tekrar deneyin.' }
      : null;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const own = this.reflector.get<RateLimitOptions[] | undefined>(RATE_LIMIT_KEY, context.getHandler()) ?? [];
    const http = context.switchToHttp();
    const req = http.getRequest<{
      ip?: string;
      user?: { id?: string };
      body?: Record<string, unknown>;
      headers?: Record<string, string | string[] | undefined>;
    }>();
    const general = this.defaultRule(context, req.user);
    const rules = general ? [general, ...own] : own;
    if (!rules.length) return true;

    for (const [i, opts] of rules.entries()) {
      const by = opts.by ?? 'ip';
      const who =
        by === 'user'
          ? `u:${req.user?.id ?? req.ip ?? '?'}`
          : by === 'ip'
            ? `ip:${req.ip ?? '?'}`
            : by === 'shop'
              ? `s:${shopOf(req.headers?.['x-shop-id']) ?? `u:${req.user?.id ?? req.ip ?? '?'}`}`
              : 'all';
      let extra = '';
      if (opts.bodyField) {
        const v = req.body?.[opts.bodyField];
        if (typeof v === 'string' && v.trim()) extra = `:${v.trim().toLowerCase().slice(0, 120)}`;
      }
      const name = opts.name ?? `${context.getClass().name}.${context.getHandler().name}.${i}`;
      const { count, retryAfter } = await this.cache.hit(`${name}:${who}${extra}`, opts.windowSeconds);
      if (count > opts.limit) {
        http.getResponse<{ setHeader(n: string, v: string): void }>().setHeader('Retry-After', String(retryAfter));
        throw new HttpException(
          opts.message ?? `Çok fazla deneme. ${retryAfter} saniye sonra tekrar deneyin.`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
    return true;
  }
}
