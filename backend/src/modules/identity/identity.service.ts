import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { createHash, randomBytes } from 'crypto';
import { DataSource } from 'typeorm';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { passwordProblem } from '../../common/utils/password-policy';
import { AuditService } from '../audit/audit.service';
import { SessionsService } from '../licensing/sessions.service';
import { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { AuthTokenPurpose } from './entities/auth-token.entity';
import { MailService } from './mail/mail.service';
import * as bcrypt from 'bcrypt';

export const RESET_TTL_MS = 30 * 60_000;
export const VERIFY_TTL_MS = 48 * 3_600_000;
export const TWO_FACTOR_LOGIN_TTL_MS = 5 * 60_000;
const SALT_ROUNDS = 10;

export const INVALID_LINK = 'Bağlantı geçersiz ya da süresi dolmuş. Yeni bir bağlantı isteyin.';

export const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');

/** Raw sorgu sonucu: SELECT satır dizisi; UPDATE/DELETE ... RETURNING [satırlar, sayı] döner. */
export function rowsOf<T = Record<string, unknown>>(res: unknown): T[] {
  const a = res as unknown[];
  return (Array.isArray(a[0]) ? a[0] : a) as T[];
}

/** E-posta, sıfırlama, şifre değiştirme, doğrulama ve yeni cihaz uyarısı. İki adımlı doğrulama: TwoFactorService. */
@Injectable()
export class IdentityService {
  private readonly logger = new Logger(IdentityService.name);

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly users: UsersService,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  // ── Belirteçler ───────────────────────────────────────────────────────

  /** Yeni belirteç üretir; yalnız SHA-256 özeti yazılır, düz hâli bir daha okunamaz. */
  async issueToken(userId: string, purpose: AuthTokenPurpose, ttlMs: number, ip = '', supersede = true): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    // Süresi çoktan geçmiş kayıtlar zaman zaman temizlenir (zamanlayıcıya bağımlı olmadan).
    if (Math.random() < 0.05) void this.purgeExpired().catch(() => undefined);
    if (supersede) {
      await this.ds.query(`UPDATE auth_tokens SET used_at = now() WHERE user_id = $1 AND purpose = $2 AND used_at IS NULL`, [userId, purpose]);
    }
    await this.ds.query(
      `INSERT INTO auth_tokens (user_id, purpose, token_hash, expires_at, ip) VALUES ($1, $2, $3, $4, $5)`,
      [userId, purpose, sha256(token), new Date(Date.now() + ttlMs), ip.slice(0, 64)],
    );
    return token;
  }

  /** Kullanmadan bakar: belirteç geçerliyse sahibi. */
  async peekToken(token: string, purpose: AuthTokenPurpose): Promise<string | null> {
    if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null;
    const r = rowsOf<{ user_id: string }>(
      await this.ds.query(
        `SELECT user_id FROM auth_tokens WHERE token_hash = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > now() AND deleted_at IS NULL`,
        [sha256(token), purpose],
      ),
    );
    return r[0]?.user_id ?? null;
  }

  /** TEK KULLANIM: tek atomik güncelleme; aynı belirteci iki istek birden tüketemez. */
  async claimToken(token: string, purpose: AuthTokenPurpose): Promise<string | null> {
    if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null;
    const r = rowsOf<{ user_id: string }>(
      await this.ds.query(
        `UPDATE auth_tokens SET used_at = now(), updated_at = now()
          WHERE token_hash = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > now() AND deleted_at IS NULL
          RETURNING user_id`,
        [sha256(token), purpose],
      ),
    );
    return r[0]?.user_id ?? null;
  }

  /** Süresi geçmiş / kullanılmış belirteçleri temizler (zamanlayıcıdan; kayıt şişmesin). */
  async purgeExpired(): Promise<void> {
    await this.ds.query(`DELETE FROM auth_tokens WHERE expires_at < now() - interval '7 days'`);
  }

  // ── Bağlantılar ───────────────────────────────────────────────────────

  /** Arayüz adresi: APP_PUBLIC_URL, yoksa PORTAL_BASE_URL'nin kökü. */
  private appUrl(): string {
    const explicit = (process.env.APP_PUBLIC_URL ?? '').trim();
    if (explicit) return explicit.replace(/\/+$/, '');
    try {
      return new URL(this.config.get<string>('business.portalBaseUrl') ?? 'http://localhost:5173').origin;
    } catch {
      return 'http://localhost:5173';
    }
  }

  private product(): string {
    return 'StockTrack';
  }

  // ── Şifremi unuttum ───────────────────────────────────────────────────

  /**
   * Sıfırlama bağlantısı ister. Yanıt hesabın var olup olmadığını SIZDIRMAZ: çağıran her durumda aynı
   * şeyi görür. İş (veritabanı + e-posta) var olan hesap için yapılır; e-posta beklenmez, gecikme farkı olmasın.
   */
  async requestPasswordReset(email: string, ip: string): Promise<void> {
    const user = await this.users.findByEmailWithPassword(email);
    if (!user || !user.isActive) return;
    const token = await this.issueToken(user.id, 'password_reset', RESET_TTL_MS, ip);
    const link = `${this.appUrl()}/reset-password?token=${token}`;
    void this.mail.send({
      to: user.email,
      subject: `${this.product()} — şifre sıfırlama`,
      text:
        `Merhaba ${user.fullName},\n\nHesabınız için şifre sıfırlama istendi. Yeni şifre belirlemek için 30 dakika içinde şu bağlantıyı açın:\n\n${link}\n\n` +
        `Bu isteği siz yapmadıysanız bu iletiyi yok sayın; şifreniz değişmez.\n`,
    });
    await this.audit.record({
      action: 'password.reset_requested',
      entity: 'auth',
      entityId: user.id,
      shopId: null,
      summary: 'Şifre sıfırlama istendi',
      actor: { userId: user.id, name: user.fullName, role: 'member' },
    });
  }

  /** Belirteçle yeni şifre. Başarıda kullanıcının TÜM oturumları kapanır. */
  async resetPassword(token: string, newPassword: string): Promise<void> {
    // Önce bakılır (kural ihlalinde belirteç yanmasın), sonra atomik tüketilir.
    const peeked = await this.peekToken(token, 'password_reset');
    if (!peeked) throw new BadRequestException(INVALID_LINK);
    const user = await this.users.findById(peeked);
    if (!user || !user.isActive) throw new BadRequestException(INVALID_LINK);
    const problem = passwordProblem(newPassword, { email: user.email, fullName: user.fullName });
    if (problem) throw new BadRequestException(problem);
    const userId = await this.claimToken(token, 'password_reset');
    if (!userId || userId !== user.id) throw new BadRequestException(INVALID_LINK);

    await this.ds.getRepository(User).update(userId, {
      passwordHash: await bcrypt.hash(newPassword, SALT_ROUNDS),
      // Eski access/refresh belgeleri (çalınmış olanlar dahil) hemen düşer.
      passwordChangedAt: new Date(),
    });
    const revoked = await this.sessions.revokeOwnOthers(userId, null, 'password');
    // Postayı alabildiğini kanıtladı: adres doğrulanmış sayılır; açık diğer sıfırlama bağlantıları ölür.
    await this.markVerified(userId, user.email);
    await this.ds.query(`UPDATE auth_tokens SET used_at = now() WHERE user_id = $1 AND purpose = 'password_reset' AND used_at IS NULL`, [userId]);
    await this.audit.record({
      action: 'password.reset',
      entity: 'auth',
      entityId: userId,
      shopId: null,
      summary: 'Şifre sıfırlandı',
      changes: { revokedSessions: revoked },
      actor: { userId, name: user.fullName, role: 'member' },
    });
    void this.mail.send({
      to: user.email,
      subject: `${this.product()} — şifreniz değiştirildi`,
      text: `Merhaba ${user.fullName},\n\nHesabınızın şifresi sıfırlandı ve tüm cihazlardaki oturumlar kapatıldı. Bu işlemi siz yapmadıysanız hemen yeni bir sıfırlama isteyin ve sistem yöneticinize bildirin.\n`,
    });
  }

  // ── Şifre değiştirme ──────────────────────────────────────────────────

  /**
   * Oturum açmış kullanıcının şifre değişikliği (mevcut şifreyi ister). `revokeOthers` (öntanımlı açık):
   * bu cihaz dışındaki oturumlar kapanır; bu cihazın oturumu açık kalır.
   */
  async changePassword(
    user: AuthenticatedUser,
    dto: { currentPassword: string; newPassword: string; revokeOthers?: boolean },
  ): Promise<{ ok: true; revokedSessions: number }> {
    const row = await this.users.findByEmailWithPassword(user.email);
    // 401 değil 400: istemci 401'i "oturum süresi doldu" sayıp çıkış yapar.
    if (!row || row.id !== user.id || !(await UsersService.verifyPassword(dto.currentPassword, row.passwordHash))) {
      throw new BadRequestException('Mevcut parola hatalı.');
    }
    if (dto.currentPassword === dto.newPassword) throw new BadRequestException('Yeni parola eskisiyle aynı olamaz.');
    const problem = passwordProblem(dto.newPassword, { email: row.email, fullName: row.fullName });
    if (problem) throw new BadRequestException(problem);

    await this.ds.getRepository(User).update(row.id, { passwordHash: await bcrypt.hash(dto.newPassword, SALT_ROUNDS) });
    let revoked = 0;
    if (dto.revokeOthers !== false) revoked = await this.sessions.revokeOwnOthers(row.id, user.sessionId ?? null, 'password');
    await this.audit.record({
      action: 'password.changed',
      entity: 'auth',
      entityId: row.id,
      shopId: null,
      summary: 'Şifre değiştirildi',
      changes: { revokedSessions: revoked },
    });
    void this.mail.send({
      to: row.email,
      subject: `${this.product()} — şifreniz değiştirildi`,
      text: `Merhaba ${row.fullName},\n\nHesabınızın şifresi değiştirildi.${revoked ? ` Diğer cihazlardaki ${revoked} oturum kapatıldı.` : ''} Bu işlemi siz yapmadıysanız hemen sistem yöneticinize bildirin.\n`,
    });
    return { ok: true, revokedSessions: revoked };
  }

  // ── E-posta doğrulama ─────────────────────────────────────────────────

  private async markVerified(userId: string, email: string): Promise<void> {
    await this.ds.query(
      `INSERT INTO user_security (user_id, email_verified_at, verified_email) VALUES ($1, now(), $2)
       ON CONFLICT (user_id) DO UPDATE SET email_verified_at = COALESCE(user_security.email_verified_at, now()),
         verified_email = $2, updated_at = now()`,
      [userId, email.toLowerCase()],
    );
  }

  /** Doğrulama bağlantısı gönderir (kayıtta ve "yeniden gönder"de). Başarısızlık asıl işlemi bozmaz. */
  async sendVerification(userId: string, ip = ''): Promise<boolean> {
    try {
      const user = await this.users.findById(userId);
      if (!user || !user.isActive) return false;
      const token = await this.issueToken(user.id, 'email_verify', VERIFY_TTL_MS, ip);
      const link = `${this.appUrl()}/verify-email?token=${token}`;
      return await this.mail.send({
        to: user.email,
        subject: `${this.product()} — e-posta adresinizi doğrulayın`,
        text: `Merhaba ${user.fullName},\n\nE-posta adresinizi doğrulamak için şu bağlantıyı açın (48 saat geçerli):\n\n${link}\n\nBu hesabı siz açmadıysanız bu iletiyi yok sayın.\n`,
      });
    } catch (err) {
      this.logger.warn(`Doğrulama bağlantısı hazırlanamadı: ${(err as Error).message}`);
      return false;
    }
  }

  async verifyEmail(token: string): Promise<{ ok: true }> {
    const userId = await this.claimToken(token, 'email_verify');
    if (!userId) throw new BadRequestException(INVALID_LINK);
    const user = await this.users.findById(userId);
    if (!user) throw new BadRequestException(INVALID_LINK);
    await this.markVerified(userId, user.email);
    await this.audit.record({
      action: 'email.verified',
      entity: 'auth',
      entityId: userId,
      shopId: null,
      summary: 'E-posta adresi doğrulandı',
      actor: { userId, name: user.fullName, role: 'member' },
    });
    return { ok: true };
  }

  async resendVerification(user: AuthenticatedUser, ip: string): Promise<{ ok: true; alreadyVerified: boolean }> {
    if (await this.isVerified(user.id, user.email)) return { ok: true, alreadyVerified: true };
    await this.sendVerification(user.id, ip);
    return { ok: true, alreadyVerified: false };
  }

  async isVerified(userId: string, email: string): Promise<boolean> {
    const r = rowsOf<{ email_verified_at: Date | null; verified_email: string | null }>(
      await this.ds.query(`SELECT email_verified_at, verified_email FROM user_security WHERE user_id = $1`, [userId]),
    );
    return !!r[0]?.email_verified_at && (r[0].verified_email ?? '') === email.toLowerCase();
  }

  // ── Güvenlik durumu ───────────────────────────────────────────────────

  async statusOf(user: AuthenticatedUser): Promise<{
    email: string;
    emailVerified: boolean;
    twoFactorEnabled: boolean;
    recoveryCodesLeft: number;
  }> {
    const r = rowsOf<{ email_verified_at: Date | null; verified_email: string | null; totp_enabled_at: Date | null; n: number }>(
      await this.ds.query(
        `SELECT email_verified_at, verified_email, totp_enabled_at, jsonb_array_length(recovery_hashes) AS n
           FROM user_security WHERE user_id = $1`,
        [user.id],
      ),
    );
    const s = r[0];
    return {
      email: user.email,
      emailVerified: !!s?.email_verified_at && (s.verified_email ?? '') === user.email.toLowerCase(),
      twoFactorEnabled: !!s?.totp_enabled_at,
      recoveryCodesLeft: s?.totp_enabled_at ? Number(s.n) : 0,
    };
  }

  /** Sistem sahibi için Platform kartı: e-posta sağlayıcısı, sahip hesaplarının durumu, doğrulanmamış hesap sayısı. */
  async platformOverview() {
    const owners = rowsOf<{ id: string; full_name: string; email: string; verified: boolean; two_factor: boolean }>(
      await this.ds.query(
        `SELECT u.id, u.full_name, u.email,
                (s.email_verified_at IS NOT NULL AND s.verified_email = lower(u.email)) AS verified,
                (s.totp_enabled_at IS NOT NULL) AS two_factor
           FROM users u LEFT JOIN user_security s ON s.user_id = u.id
          WHERE u.role = 'owner' AND u.deleted_at IS NULL ORDER BY u.full_name`,
      ),
    );
    const counts = rowsOf<{ total: string; unverified: string; with2fa: string }>(
      await this.ds.query(
        `SELECT count(*) AS total,
                count(*) FILTER (WHERE NOT (s.email_verified_at IS NOT NULL AND s.verified_email = lower(u.email))) AS unverified,
                count(*) FILTER (WHERE s.totp_enabled_at IS NOT NULL) AS with2fa
           FROM users u LEFT JOIN user_security s ON s.user_id = u.id
          WHERE u.deleted_at IS NULL AND u.is_active`,
      ),
    )[0];
    return {
      mail: { configured: this.mail.configured, provider: this.mail.provider },
      owners: owners.map((o) => ({ id: o.id, fullName: o.full_name, email: o.email, emailVerified: !!o.verified, twoFactorEnabled: !!o.two_factor })),
      totalAccounts: Number(counts?.total ?? 0),
      unverifiedAccounts: Number(counts?.unverified ?? 0),
      twoFactorAccounts: Number(counts?.with2fa ?? 0),
    };
  }

  /** Sistem sahibi: bir kullanıcının 2FA'sını sıfırlar (telefon + kurtarma kodları kaybolduysa). */
  async resetTwoFactorByOwner(targetUserId: string, byUser: AuthenticatedUser): Promise<void> {
    const target = await this.users.findById(targetUserId);
    if (!target) throw new BadRequestException('Kullanıcı bulunamadı.');
    if (target.id === byUser.id) throw new ForbiddenException('Kendi iki adımlı doğrulamanızı Hesabım › Güvenlik ekranından kapatın.');
    await this.ds.query(
      `UPDATE user_security SET totp_secret = NULL, totp_pending_secret = NULL, totp_enabled_at = NULL, totp_last_step = NULL,
              recovery_hashes = '[]'::jsonb, updated_at = now() WHERE user_id = $1`,
      [targetUserId],
    );
    await this.ds.query(`UPDATE auth_tokens SET used_at = now() WHERE user_id = $1 AND purpose = 'two_factor_login' AND used_at IS NULL`, [targetUserId]);
    await this.audit.record({
      action: '2fa.reset',
      entity: 'auth',
      entityId: targetUserId,
      shopId: null,
      summary: `İki adımlı doğrulama sistem sahibince sıfırlandı: ${target.email}`,
    });
  }

  // ── Yeni cihaz uyarısı ────────────────────────────────────────────────

  /**
   * Bu kullanıcı bu cihaz etiketiyle (ör. "Chrome · Windows") daha önce hiç oturum açmış mı? Hiç oturumu
   * olmayan kullanıcının ilk girişi "yeni cihaz" sayılmaz (kayıt sonrası ilk giriş için posta yağmasın).
   */
  async isNewDevice(userId: string, deviceLabel: string): Promise<boolean> {
    const r = rowsOf<{ total: string; same: string }>(
      await this.ds.query(
        `SELECT count(*) AS total, count(*) FILTER (WHERE device_label = $2) AS same FROM user_sessions WHERE user_id = $1`,
        [userId, deviceLabel],
      ),
    )[0];
    return Number(r?.total ?? 0) > 0 && Number(r?.same ?? 0) === 0;
  }

  notifyNewDevice(user: { id: string; email: string; fullName: string }, deviceLabel: string, ip: string): void {
    const when = new Date().toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' });
    void this.mail.send({
      to: user.email,
      subject: `${this.product()} — yeni cihazdan giriş`,
      text:
        `Merhaba ${user.fullName},\n\nHesabınıza yeni bir cihazdan giriş yapıldı:\n\n  Cihaz: ${deviceLabel}\n  IP adresi: ${ip || 'bilinmiyor'}\n  Zaman: ${when}\n\n` +
        `Bu sizseniz bir işlem yapmanız gerekmez. Siz değilseniz şifrenizi hemen değiştirin ve Cihazlarım ekranından oturumu kapatın.\n`,
    });
    void this.audit.record({
      action: 'login.new_device',
      entity: 'auth',
      entityId: user.id,
      shopId: null,
      summary: `Yeni cihazdan giriş: ${deviceLabel}`,
      changes: { deviceLabel, ip },
      actor: { userId: user.id, name: user.fullName, role: 'member' },
    });
  }

  /** İki adımlı doğrulama açıldı/kapandı gibi olaylarda kullanıcıya bildirim. */
  notifySecurityChange(user: { email: string; fullName: string }, what: string): void {
    void this.mail.send({
      to: user.email,
      subject: `${this.product()} — hesap güvenliği`,
      text: `Merhaba ${user.fullName},\n\n${what}\n\nBu işlemi siz yapmadıysanız hemen sistem yöneticinize bildirin.\n`,
    });
  }

}
