import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { JwtConfig } from '../../config/configuration';
import { UsersService } from '../users/users.service';
import { User } from '../users/entities/user.entity';
import { issuedBeforePasswordChange, JwtPayload } from './strategies/jwt.strategy';
import { LoginDto } from './dto/login.dto';
import { LoginThrottle } from './login-throttle';
import { SessionMeta, SessionsService } from '../licensing/sessions.service';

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

@Injectable()
export class AuthService {
  private readonly jwtConfig: JwtConfig;

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    configService: ConfigService,
    private readonly throttle: LoginThrottle,
    private readonly sessions: SessionsService,
  ) {
    this.jwtConfig = configService.get<JwtConfig>('jwt')!;
  }

  /** `ip`: istemci adresi (başarısız deneme sınırı için; bkz. LoginThrottle). */
  async login(dto: LoginDto, ip = '?', userAgent?: string): Promise<AuthResult> {
    await this.throttle.assertAllowed(dto.email, ip);
    const user = await this.usersService.findByEmailWithPassword(dto.email);
    if (!user || !user.isActive) {
      await UsersService.burnPasswordCheck(dto.password);
      await this.throttle.failed(dto.email, ip);
      throw new UnauthorizedException('E-posta veya parola hatalı.');
    }
    const valid = await UsersService.verifyPassword(
      dto.password,
      user.passwordHash,
    );
    if (!valid) {
      await this.throttle.failed(dto.email, ip);
      throw new UnauthorizedException('E-posta veya parola hatalı.');
    }
    // Parola doğru: oturum (cihaz) kaydı açılır. Cihaz limiti doluysa 409 DEVICE_LIMIT (başarısız deneme
    // sayılmaz); istekte kapatma seçimi varsa önce o oturumlar kapatılır.
    const session = await this.sessions.open(user, { ip, userAgent }, {
      revokeOwnOthers: dto.revokeOwnOthers,
      revokeSessionIds: dto.revokeSessionIds,
    });
    return this.buildAuthResult(user, session.id);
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
      return this.signTokens(user, sid);
    } catch {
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
