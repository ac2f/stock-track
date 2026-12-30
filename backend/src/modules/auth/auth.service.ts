import { BadRequestException, HttpException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { createHash } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { JwtConfig } from '../../config/configuration';
import { UsersService } from '../users/users.service';
import { User } from '../users/entities/user.entity';
import { issuedBeforePasswordChange, JwtPayload } from './strategies/jwt.strategy';
import { LoginDto } from './dto/login.dto';
import { LoginThrottle } from './login-throttle';
import { deviceLabel, DeviceLimitException, SessionMeta, SessionsService } from '../licensing/sessions.service';
import { IdentityService, rowsOf, TWO_FACTOR_LOGIN_TTL_MS } from '../identity/identity.service';
import { TwoFactorService, TWO_FACTOR_TOKEN_MAX_ATTEMPTS } from '../identity/two-factor.service';
import { AuditService } from '../audit/audit.service';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { TwoFactorLoginDto } from './dto/two-factor-login.dto';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResult extends AuthTokens {
  user: {
    id: string;
    fullName: string;
    email: string;
    role: string;
    kind: 'business' | 'customer';
  };
}

/** Parola doğru ama hesapta iki adımlı doğrulama açık: ikinci adım (POST /auth/2fa/login) gerekir. */
export interface TwoFactorChallenge {
  twoFactorRequired: true;
  /** Kısa ömürlü (5 dk), tek kullanımlık ara belirteç. Oturum değildir; hiçbir uca girmez. */
  twoFactorToken: string;
}

/** Belgenin kendisi mi geçersiz (imza, süre, kapatılmış oturum, silinmiş kullanıcı), yoksa sunucu mu yanıt veremedi? */
function isRefusal(err: unknown): boolean {
  if (err instanceof HttpException) return err.getStatus() < 500;
  return ['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'].includes((err as Error)?.name);
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly jwtConfig: JwtConfig;

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    configService: ConfigService,
    private readonly throttle: LoginThrottle,
    private readonly sessions: SessionsService,
    private readonly identity: IdentityService,
    private readonly twoFactor: TwoFactorService,
    private readonly audit: AuditService,
    @InjectDataSource() private readonly ds: DataSource,
  ) {
    this.jwtConfig = configService.get<JwtConfig>('jwt')!;
  }

  /** `ip`: istemci adresi (başarısız deneme sınırı için; bkz. LoginThrottle). */
  async login(dto: LoginDto, ip = '?', userAgent?: string): Promise<AuthResult | TwoFactorChallenge> {
    await this.throttle.reserve(dto.email, ip);
    const user = await this.usersService.findByEmailWithPassword(dto.email);
    if (!user || !user.isActive) {
      await UsersService.burnPasswordCheck(dto.password);
      throw new UnauthorizedException('E-posta veya parola hatalı.');
    }
    const valid = await UsersService.verifyPassword(
      dto.password,
      user.passwordHash,
    );
    if (!valid) {
      throw new UnauthorizedException('E-posta veya parola hatalı.');
    }
    await this.throttle.release(dto.email, ip);
    // İki adımlı doğrulama açıksa oturum/cihaz kaydı AÇILMAZ: yalnız kısa ömürlü ara belirteç verilir.
    if (await this.twoFactor.isEnabled(user.id)) {
      const twoFactorToken = await this.identity.issueToken(user.id, 'two_factor_login', TWO_FACTOR_LOGIN_TTL_MS, ip);
      return { twoFactorRequired: true, twoFactorToken };
    }
    return this.openSessionFor(user, ip, userAgent, dto);
  }

  /**
   * Parola (ve varsa 2. adım) doğru: oturum (cihaz) kaydı açılır. Cihaz limiti doluysa 409 DEVICE_LIMIT
   * (başarısız deneme sayılmaz); istekte kapatma seçimi varsa önce o oturumlar kapatılır. Daha önce
   * görülmemiş cihaz etiketi için kullanıcıya e-posta uyarısı gider.
   */
  private async openSessionFor(
    user: User,
    ip: string,
    userAgent: string | undefined,
    pick: { revokeOwnOthers?: boolean; revokeSessionIds?: string[] },
  ): Promise<AuthResult> {
    const label = deviceLabel(userAgent);
    const novel = await this.identity.isNewDevice(user.id, label).catch(() => false);
    const session = await this.sessions.open(user, { ip, userAgent }, {
      revokeOwnOthers: pick.revokeOwnOthers,
      revokeSessionIds: pick.revokeSessionIds,
    });
    if (novel) this.identity.notifyNewDevice(user, label, ip);
    return this.buildAuthResult(user, session.id);
  }

  /**
   * İkinci adım: ara belirteç + TOTP ya da kurtarma kodu. Belirteç TEK KULLANIMLIDIR (atomik tüketilir), 5 dakika
   * yaşar ve en çok 5 yanlış kod kabul eder. Cihaz limiti dolu (409) çıkarsa belirteç ve kabul edilmiş kod
   * korunur: kişi kapatılacak oturumu seçip yeniden dener, yeni kod gerekmez.
   */
  async completeTwoFactor(dto: TwoFactorLoginDto, ip = '?', userAgent?: string): Promise<AuthResult> {
    const dead = () => new UnauthorizedException('Doğrulama süresi doldu. Lütfen yeniden giriş yapın.');
    const tokenHash = createHash('sha256').update(dto.twoFactorToken).digest('hex');
    const row = rowsOf<{ id: string; user_id: string; verified_at: Date | null }>(
      await this.ds.query(
        `SELECT id, user_id, verified_at FROM auth_tokens
          WHERE token_hash = $1 AND purpose = 'two_factor_login' AND used_at IS NULL AND expires_at > now() AND deleted_at IS NULL`,
        [tokenHash],
      ),
    )[0];
    if (!row) throw dead();
    const user = await this.usersService.findById(row.user_id);
    if (!user || !user.isActive) throw dead();

    if (!row.verified_at) {
      if (!dto.code) throw new BadRequestException('Doğrulama kodunu girin.');
      const kind = await this.twoFactor.verifyCode(user.id, dto.code);
      if (!kind) {
        // Yanlış kod: sayaç artar, sınırda belirteç ölür (yeni parola girişi gerekir).
        await this.ds.query(
          `UPDATE auth_tokens SET attempts = attempts + 1, updated_at = now(),
                  used_at = CASE WHEN attempts + 1 >= $2 THEN now() ELSE used_at END
            WHERE id = $1 AND used_at IS NULL`,
          [row.id, TWO_FACTOR_TOKEN_MAX_ATTEMPTS],
        );
        await this.audit.record({
          action: 'login.failed',
          entity: 'auth',
          entityId: user.id,
          shopId: null,
          summary: `İkinci adım kodu hatalı: ${user.email.slice(0, 120)}`,
          actor: { userId: user.id, name: user.fullName, role: 'member' },
        });
        throw new UnauthorizedException('Doğrulama kodu hatalı.');
      }
      await this.ds.query(`UPDATE auth_tokens SET verified_at = now() WHERE id = $1`, [row.id]);
    }

    // Atomik tüketim: aynı belirteçle iki istek birden oturum açamaz.
    const claimed = rowsOf(
      await this.ds.query(`UPDATE auth_tokens SET used_at = now(), updated_at = now() WHERE id = $1 AND used_at IS NULL RETURNING id`, [row.id]),
    );
    if (!claimed.length) throw dead();
    try {
      return await this.openSessionFor(user, ip, userAgent, dto);
    } catch (err) {
      // Cihaz limiti / seçim reddi: belirteç yeniden kullanılabilir kalsın (kod zaten kabul edildi).
      await this.ds.query(`UPDATE auth_tokens SET used_at = NULL WHERE id = $1`, [row.id]);
      if (!(err instanceof DeviceLimitException)) this.logger.debug(`İkinci adım sonrası oturum açılamadı: ${(err as Error).message}`);
      throw err;
    }
  }

  /**
   * Yenileme: belge oturum (cihaz) kaydına bağlıdır (`sid`). Oturum kapatılmışsa (çıkış, yönetici, sistem
   * sahibi, limit) yenilenmez. `sid` taşımayan eski belge bir kez yeni oturuma çevrilir (yükseltmede herkes
   * yeniden giriş yapmak zorunda kalmasın); cihaz limiti doluysa reddedilir ve kişi giriş ekranına döner.
   */
  async refresh(refreshToken: string, meta: SessionMeta = {}): Promise<AuthTokens> {
    try {
      const payload = await this.jwtService.verifyAsync<JwtPayload>(
        refreshToken,
        { secret: this.jwtConfig.refreshSecret },
      );
      const user = await this.usersService.findOne(payload.sub);
      if (!user.isActive || issuedBeforePasswordChange(payload.iat, user.passwordChangedAt ? new Date(user.passwordChangedAt).getTime() : 0)) {
        throw new UnauthorizedException();
      }
      let sid = payload.sid;
      if (sid) {
        if (!(await this.sessions.touch(sid, user.id))) throw new UnauthorizedException();
      } else {
        sid = (await this.sessions.open(user, meta)).id;
      }
      return await this.signTokens(user, sid);
    } catch (err) {
      // Veritabanı kesintisi, yeniden başlama gibi geçici hatalar "belge geçersiz" sayılmaz: 401 dönünce cihaz
      // oturumu siliyor, kişi durup dururken giriş ekranına düşüyordu.
      if (!isRefusal(err)) throw err;
      throw new UnauthorizedException('Yenileme token geçersiz veya süresi dolmuş.');
    }
  }

  /**
   * Çıkış: yenileme belgesinin oturumu kapatılır (süresi geçmiş belge de kabul edilir; yanıt her durumda aynı).
   */
  async logout(refreshToken: string): Promise<void> {
    try {
      const payload = await this.jwtService.verifyAsync<JwtPayload>(refreshToken, {
        secret: this.jwtConfig.refreshSecret,
        ignoreExpiration: true,
      });
      if (payload?.sid && payload.sub) await this.sessions.revokeOwn(payload.sid, payload.sub, 'logout');
    } catch {
      /* geçersiz belge: kapatılacak oturum yok */
    }
  }

  /** Parola sormadan oturum açar (kayıt tamamlanınca): yalnız güvenilir iç akışlar çağırır. */
  async issueFor(user: User): Promise<AuthResult> {
    const session = await this.sessions.open(user, {});
    return this.buildAuthResult(user, session.id);
  }

  private async buildAuthResult(user: User, sid: string): Promise<AuthResult> {
    const tokens = await this.signTokens(user, sid);
    return {
      ...tokens,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        kind: user.kind === 'customer' ? 'customer' : 'business',
      },
    };
  }

  /** Belgeler oturum kimliğini (`sid`) taşır: oturum kapatılınca ikisi de geçersiz olur. */
  private async signTokens(user: User, sid: string): Promise<AuthTokens> {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
      sid,
    };
    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: this.jwtConfig.accessSecret,
        expiresIn: this.jwtConfig.accessExpiresIn,
      }),
      this.jwtService.signAsync(payload, {
        secret: this.jwtConfig.refreshSecret,
        expiresIn: this.jwtConfig.refreshExpiresIn,
      }),
    ]);
    return { accessToken, refreshToken };
  }
}
