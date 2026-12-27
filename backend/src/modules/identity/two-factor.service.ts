import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CacheService } from '../../common/cache/cache.service';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { AuditService } from '../audit/audit.service';
import { UsersService } from '../users/users.service';
import { IdentityService, rowsOf, sha256 } from './identity.service';
import { keyFromSecret, open, seal } from './secret-box';
import {
  base32Decode,
  generateRecoveryCodes,
  generateSecret,
  looksLikeRecoveryCode,
  normalizeRecoveryCode,
  otpauthUri,
  verifyTotp,
} from './totp';

/** Yanlış 2. adım kodu sınırı: hesap başına 15 dakikada 10 (6 haneli kod kaba kuvvete açık kalmasın). */
const FAIL_WINDOW_SECONDS = 900;
const FAIL_LIMIT = 10;
/** Bir ara belirteç en çok bu kadar yanlış kod kabul eder, sonra ölür. */
export const TWO_FACTOR_TOKEN_MAX_ATTEMPTS = 5;

export class TwoFactorLimitedException extends HttpException {
  constructor(retryAfter: number) {
    super(`Çok fazla hatalı doğrulama kodu. ${retryAfter} saniye sonra tekrar deneyin.`, HttpStatus.TOO_MANY_REQUESTS);
  }
}

export type CodeKind = 'totp' | 'recovery';

/** İki adımlı doğrulama (TOTP, RFC 6238) ve kurtarma kodları. */
@Injectable()
export class TwoFactorService {
  private readonly key: Buffer;

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly cache: CacheService,
    private readonly audit: AuditService,
    private readonly identity: IdentityService,
    private readonly users: UsersService,
    config: ConfigService,
  ) {
    this.key = keyFromSecret(process.env.TWO_FACTOR_ENC_KEY || config.get<string>('jwt.refreshSecret') || 'stocktrack');
  }

  async isEnabled(userId: string): Promise<boolean> {
    const r = rowsOf(await this.ds.query(`SELECT 1 FROM user_security WHERE user_id = $1 AND totp_enabled_at IS NOT NULL`, [userId]));
    return r.length > 0;
  }

  // ── Sınır ─────────────────────────────────────────────────────────────

  private failKey(userId: string): string {
    return `2fa-fail:${userId}`;
  }

  /** Kod denenmeden ÖNCE sayılır: aynı anda gelen yüzlerce kod sınırı birlikte geçemesin. */
  private async reserveAttempt(userId: string): Promise<void> {
    const { count, retryAfter } = await this.cache.hit(this.failKey(userId), FAIL_WINDOW_SECONDS);
    if (count > FAIL_LIMIT) throw new TwoFactorLimitedException(retryAfter);
  }

  // ── Kodu doğrulama ────────────────────────────────────────────────────

  /**
   * Kodu (TOTP ya da kurtarma kodu) doğrular. Aynı TOTP adımı ikinci kez kabul edilmez; kurtarma kodu
   * kullanılınca listeden çıkar. Satır kilitlenir: iki eşzamanlı istek aynı kodu birlikte tüketemez.
   */
  async verifyCode(userId: string, rawCode: string): Promise<CodeKind | null> {
    await this.reserveAttempt(userId);
    const code = String(rawCode ?? '').trim();
    const kind = await this.ds.transaction(async (m): Promise<CodeKind | null> => {
      const row = rowsOf<{ totp_secret: string | null; totp_last_step: string | null; recovery_hashes: string[] }>(
        await m.query(
          `SELECT totp_secret, totp_last_step, recovery_hashes FROM user_security
            WHERE user_id = $1 AND totp_enabled_at IS NOT NULL FOR UPDATE`,
          [userId],
        ),
      )[0];
      if (!row) return null;
      if (looksLikeRecoveryCode(code)) {
        const h = sha256(normalizeRecoveryCode(code));
        const left = (row.recovery_hashes ?? []).filter((x) => x !== h);
        if (left.length === (row.recovery_hashes ?? []).length) return null;
        await m.query(`UPDATE user_security SET recovery_hashes = $2::jsonb, updated_at = now() WHERE user_id = $1`, [userId, JSON.stringify(left)]);
        return 'recovery';
      }
      const secret = row.totp_secret ? open(row.totp_secret, this.key) : null;
      if (!secret) return null;
      const step = verifyTotp(base32Decode(secret), code.replace(/\s/g, ''));
      if (step === null) return null;
      // Tekrar kullanım: kabul edilen son adımdan büyük olmalı.
      if (row.totp_last_step !== null && step <= Number(row.totp_last_step)) return null;
      await m.query(`UPDATE user_security SET totp_last_step = $2, updated_at = now() WHERE user_id = $1`, [userId, step]);
      return 'totp';
    });
    if (!kind) return null;
    await this.cache.unhit(this.failKey(userId)); // doğru kod sayılmaz
    if (kind === 'recovery') {
      await this.audit.record({
        action: '2fa.recovery_used',
        entity: 'auth',
        entityId: userId,
        shopId: null,
        summary: 'Kurtarma kodu kullanıldı',
        actor: { userId, role: 'member' },
      });
    }
    return kind;
  }

  // ── Kurulum ───────────────────────────────────────────────────────────

  private async assertPassword(user: AuthenticatedUser, password: string): Promise<void> {
    const row = await this.users.findByEmailWithPassword(user.email);
    if (!row || row.id !== user.id || !(await UsersService.verifyPassword(password ?? '', row.passwordHash))) {
      throw new BadRequestException('Parola hatalı.');
    }
  }

  /** Kurulumu başlatır: yeni gizli anahtar (henüz etkin değil). QR yok: anahtar ve otpauth:// adresi metin olarak döner. */
  async beginSetup(user: AuthenticatedUser, password: string): Promise<{ secret: string; otpauthUri: string; issuer: string }> {
    await this.assertPassword(user, password);
    if (await this.isEnabled(user.id)) throw new ConflictException('İki adımlı doğrulama zaten açık.');
    const secret = generateSecret();
    await this.ds.query(
      `INSERT INTO user_security (user_id, totp_pending_secret) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET totp_pending_secret = $2, updated_at = now()`,
      [user.id, seal(secret, this.key)],
    );
    await this.audit.record({ action: '2fa.setup_started', entity: 'auth', entityId: user.id, shopId: null, summary: 'İki adımlı doğrulama kurulumu başlatıldı' });
    const issuer = 'StockTrack';
    return { secret, otpauthUri: otpauthUri(secret, user.email, issuer), issuer };
  }

  /** Uygulamadaki ilk kodu doğrular, 2FA'yı açar ve 10 kurtarma kodunu BİR KEZ gösterir. */
  async enable(user: AuthenticatedUser, code: string): Promise<{ recoveryCodes: string[] }> {
    const row = rowsOf<{ totp_pending_secret: string | null; totp_enabled_at: Date | null }>(
      await this.ds.query(`SELECT totp_pending_secret, totp_enabled_at FROM user_security WHERE user_id = $1`, [user.id]),
    )[0];
    if (row?.totp_enabled_at) throw new ConflictException('İki adımlı doğrulama zaten açık.');
    const secret = row?.totp_pending_secret ? open(row.totp_pending_secret, this.key) : null;
    if (!secret) throw new BadRequestException('Önce kurulumu başlatın.');
    await this.reserveAttempt(user.id);
    const step = verifyTotp(base32Decode(secret), String(code ?? '').replace(/\s/g, ''));
    if (step === null) {
      throw new BadRequestException('Kod hatalı. Uygulamadaki güncel 6 haneli kodu girin.');
    }
    await this.cache.unhit(this.failKey(user.id));
    const codes = generateRecoveryCodes(10);
    await this.ds.query(
      `UPDATE user_security SET totp_secret = totp_pending_secret, totp_pending_secret = NULL, totp_enabled_at = now(),
              totp_last_step = $2, recovery_hashes = $3::jsonb, updated_at = now()
        WHERE user_id = $1 AND totp_enabled_at IS NULL`,
      [user.id, step, JSON.stringify(codes.map((c) => sha256(normalizeRecoveryCode(c))))],
    );
    await this.audit.record({ action: '2fa.enabled', entity: 'auth', entityId: user.id, shopId: null, summary: 'İki adımlı doğrulama açıldı' });
    this.identity.notifySecurityChange(user, 'İki adımlı doğrulama hesabınız için açıldı.');
    return { recoveryCodes: codes };
  }

  /** Kapatma: parola + güncel kod (ya da kurtarma kodu). Çalınmış oturum 2FA'yı tek başına kapatamaz. */
  async disable(user: AuthenticatedUser, password: string, code: string): Promise<void> {
    await this.assertPassword(user, password);
    if (!(await this.isEnabled(user.id))) throw new BadRequestException('İki adımlı doğrulama açık değil.');
    if (!(await this.verifyCode(user.id, code))) throw new BadRequestException('Kod hatalı.');
    await this.ds.query(
      `UPDATE user_security SET totp_secret = NULL, totp_pending_secret = NULL, totp_enabled_at = NULL, totp_last_step = NULL,
              recovery_hashes = '[]'::jsonb, updated_at = now() WHERE user_id = $1`,
      [user.id],
    );
    await this.audit.record({ action: '2fa.disabled', entity: 'auth', entityId: user.id, shopId: null, summary: 'İki adımlı doğrulama kapatıldı' });
    this.identity.notifySecurityChange(user, 'İki adımlı doğrulama hesabınız için kapatıldı.');
  }

  /** Yeni kurtarma kodu seti (eskiler geçersiz): parola + güncel kod ister. */
  async regenerateRecoveryCodes(user: AuthenticatedUser, password: string, code: string): Promise<{ recoveryCodes: string[] }> {
    await this.assertPassword(user, password);
    if (!(await this.isEnabled(user.id))) throw new BadRequestException('İki adımlı doğrulama açık değil.');
    if (!(await this.verifyCode(user.id, code))) throw new BadRequestException('Kod hatalı.');
    const codes = generateRecoveryCodes(10);
    await this.ds.query(`UPDATE user_security SET recovery_hashes = $2::jsonb, updated_at = now() WHERE user_id = $1`, [
      user.id,
      JSON.stringify(codes.map((c) => sha256(normalizeRecoveryCode(c)))),
    ]);
    await this.audit.record({ action: '2fa.recovery_regenerated', entity: 'auth', entityId: user.id, shopId: null, summary: 'Kurtarma kodları yenilendi' });
    return { recoveryCodes: codes };
  }
}
