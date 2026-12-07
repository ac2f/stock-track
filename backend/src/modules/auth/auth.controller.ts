import { Body, Controller, Get, Headers, HttpCode, Ip, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import {
  CurrentUser,
  AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { ShopAccessService } from '../shops/shop-access.service';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { LoginLimitedException } from './login-throttle';
import { RefreshDto } from './dto/refresh.dto';
import { NoShop } from '../../common/shop/shop-access.decorator';
import { SyncSkip } from '../sync/sync.decorators';
import { RateLimit } from '../../common/cache/rate-limit';
import { AnyAccountKind } from '../../common/decorators/account-kind.decorator';
import { AuditService } from '../audit/audit.service';
import { IdentityService } from '../identity/identity.service';
import { TwoFactorLoginDto } from './dto/two-factor-login.dto';
import { TwoFactorLimitedException } from '../identity/two-factor.service';

@ApiTags('auth')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly shopAccess: ShopAccessService,
    private readonly audit: AuditService,
    private readonly identity: IdentityService,
  ) {}

  // Kaba kuvvet denemesine karşı: başarısız denemeler hesap+adres, adres ve hesap başına sayılır (LoginThrottle;
  // doğru parolayla giren sayılmaz → başkası hesabı kilitleyemez). Burada yalnız adres başına istek seli sınırı.
  @RateLimit({ name: 'login-ip', by: 'ip', limit: 300, windowSeconds: 900 })
  @Public()
  @SyncSkip()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      const result = await this.authService.login(dto, ip, userAgent);
      // İkinci adım bekleniyor: oturum henüz yok, "giriş" kaydı ikinci adım bitince yazılır.
      if ('twoFactorRequired' in result) return result;
      await this.recordLogin(result);
      return result;
    } catch (err) {
      if (err instanceof LoginLimitedException) res.setHeader('Retry-After', String(err.retryAfter));
      // Başarısız giriş: denenen e-posta yazılır, parola asla.
      await this.audit.record({
        action: err instanceof LoginLimitedException ? 'login.blocked' : 'login.failed',
        entity: 'auth',
        shopId: null,
        summary: `Başarısız giriş: ${String(dto.email).slice(0, 120)}`,
        changes: { email: String(dto.email).slice(0, 120) },
      });
      throw err;
    }
  }

  /**
   * Girişin ikinci adımı (iki adımlı doğrulama açık hesaplar): ara belirteç + kod. Hız sınırı: adres başına burada,
   * hesap başına yanlış kod sınırı ve belirteç başına 5 deneme serviste.
   */
  @RateLimit({ name: 'login-2fa-ip', by: 'ip', limit: 60, windowSeconds: 900 })
  @Public()
  @SyncSkip()
  @Post('2fa/login')
  @HttpCode(200)
  async loginSecondStep(
    @Body() dto: TwoFactorLoginDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      const result = await this.authService.completeTwoFactor(dto, ip, userAgent);
      await this.recordLogin(result);
      return result;
    } catch (err) {
      if (err instanceof TwoFactorLimitedException) res.setHeader('Retry-After', '900');
      throw err;
    }
  }

  private async recordLogin(result: { user: { id: string; fullName: string; role: string } }): Promise<void> {
    // Denetim: giriş (kayıt başarısız olsa da giriş bozulmaz).
    await this.audit.record({
      action: 'login',
      entity: 'auth',
      entityId: result.user.id,
      shopId: null,
      summary: 'Oturum açıldı',
      actor: { userId: result.user.id, name: result.user.fullName, role: result.user.role === 'owner' ? 'owner' : 'member' },
    });
  }

  @RateLimit({ name: 'refresh-ip', by: 'ip', limit: 300, windowSeconds: 900 })
  @Public()
  @SyncSkip()
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body() dto: RefreshDto, @Ip() ip: string, @Headers('user-agent') userAgent: string | undefined) {
    return this.authService.refresh(dto.refreshToken, { ip, userAgent });
  }

  /** Çıkış: bu cihazın oturumu sunucuda kapanır (yenileme belgesi bir daha geçmez). */
  @RateLimit({ name: 'logout-ip', by: 'ip', limit: 300, windowSeconds: 900 })
  @Public()
  @SyncSkip()
  @Post('logout')
  @HttpCode(200)
  async logout(@Body() dto: RefreshDto) {
    await this.authService.logout(dto.refreshToken);
    return { ok: true };
  }

  /** Oturumdaki kullanıcı ve girebildiği dükkânlar (izinleriyle). Müşteri hesabında dükkân listesi boştur. */
  @ApiBearerAuth()
  @AnyAccountKind()
  @NoShop()
  @Get('me')
  async me(@CurrentUser() user: AuthenticatedUser) {
    // Doğrulama bandı ve güvenlik ekranı için: e-posta doğrulandı mı, iki adımlı doğrulama açık mı.
    const sec = await this.identity.statusOf(user);
    const security = { emailVerified: sec.emailVerified, twoFactorEnabled: sec.twoFactorEnabled };
    if (user.kind === 'customer') return { ...user, ...security, shops: [] };
    return { ...user, ...security, shops: await this.shopAccess.listFor(user) };
  }
}
