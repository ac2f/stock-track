import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { CacheService } from '../../common/cache/cache.service';

/** Başarısız giriş sınırları (15 dakikalık pencerede). */
export const LOGIN_WINDOW_SECONDS = 900;
export const LOGIN_LIMITS = {
  /** Bir hesaba tek adresten: parola tahmini burada durur. */
  accountIp: 10,
  /** Tek adresten, bütün hesaplara (parola püskürtme). */
  ip: 100,
  /** Bir hesaba bütün adreslerden (dağıtık tahmin). Tek adresten en çok 10 sayılır: kilitlemek için 20 adres gerekir. */
  account: 200,
};

/** Sınır doldu (429); `retryAfter` saniye sonra yeniden denenebilir. */
export class LoginLimitedException extends HttpException {
  constructor(readonly retryAfter: number) {
    super(`Çok fazla hatalı deneme. ${retryAfter} saniye sonra tekrar deneyin.`, HttpStatus.TOO_MANY_REQUESTS);
  }
}

/**
 * Giriş denemesi sınırı. Yalnız BAŞARISIZ denemeler sayılı kalır: doğru parolayla giren kullanıcı sayaç
 * doldurmaz. Hesap başına sınır adres başına sınırla birlikte tutulur. Eskiden hesap başına sınırı
 * (50 istek, başarılılar dahil) başkası doldurabiliyor, gerçek kullanıcı da kendi doğru parolasıyla
 * 15 dakika giremiyordu (hesap kilitleme saldırısı).
 */
@Injectable()
export class LoginThrottle {
  constructor(private readonly cache: CacheService) {}

  private keys(email: string, ip: string): [string, number][] {
    const acct = email.trim().toLowerCase().slice(0, 200);
    return [
      [`login-fail:acct-ip:${acct}:${ip}`, LOGIN_LIMITS.accountIp],
      [`login-fail:ip:${ip}`, LOGIN_LIMITS.ip],
      [`login-fail:acct:${acct}`, LOGIN_LIMITS.account],
    ];
  }

  /**
   * Denemeden ÖNCE: deneme sayılır, sınır dolmuşsa 429 (parola hiç denenmez). Önce sayılır ki aynı anda gelen yüzlerce
   * istek, hiçbiri henüz sayılmadan sınırı birlikte geçemesin. Dar sınır önce: dolmuşsa hesabın genel sayacı artmaz
   * (tek adres hesabı herkese kilitleyemez).
   */
  async reserve(email: string, ip: string): Promise<void> {
    for (const [key, limit] of this.keys(email, ip)) {
      const { count, retryAfter } = await this.cache.hit(key, LOGIN_WINDOW_SECONDS);
      if (count > limit) throw new LoginLimitedException(retryAfter);
    }
  }

  /** Parola doğru çıktı: deneme sayılmaz. */
  async release(email: string, ip: string): Promise<void> {
    for (const [key] of this.keys(email, ip)) await this.cache.unhit(key);
  }
}
