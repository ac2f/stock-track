import { Body, Controller, Get, HttpCode, Ip, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AnyAccountKind } from '../../common/decorators/account-kind.decorator';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/user-role.enum';
import { RateLimit } from '../../common/cache/rate-limit';
import { NoShop } from '../../common/shop/shop-access.decorator';
import { PrimaryOnly, SyncSkip } from '../sync/sync.decorators';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  TwoFactorDisableDto,
  TwoFactorEnableDto,
  TwoFactorSetupDto,
  VerifyEmailDto,
} from './dto/identity.dto';
import { IdentityService } from './identity.service';
import { TwoFactorService } from './two-factor.service';

/**
 * Kimlik ve hesap güvenliği (docs/GUVENLIK.md). Herkese açık uçlar (şifremi unuttum, sıfırlama, e-posta doğrulama)
 * oturumsuz çalışır; gerisi oturumlu ve HER İKİ hesap türüne açıktır (işletme personeli ve müşteri hesabı kendi
 * şifresini/2FA'sını yönetir). Hepsi yalnız merkezde (yerel sunucu e-posta ve gizli anahtar tutmaz).
 */
@ApiTags('auth')
@NoShop()
@SyncSkip()
@PrimaryOnly()
@Controller({ path: 'auth', version: '1' })
export class IdentityController {
  constructor(
    private readonly identity: IdentityService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  // ── Herkese açık ──────────────────────────────────────────────────────

  /** Yanıt hesabın var olup olmadığını sızdırmaz; adres başına ve e-posta başına hız sınırı. */
  @RateLimit(
    { name: 'forgot-ip', by: 'ip', limit: 10, windowSeconds: 3600 },
    { name: 'forgot-email', by: 'none', bodyField: 'email', limit: 5, windowSeconds: 3600 },
  )
  @Public()
  @Post('forgot-password')
  @HttpCode(200)
  async forgot(@Body() dto: ForgotPasswordDto, @Ip() ip: string) {
    await this.identity.requestPasswordReset(dto.email, ip);
    return { ok: true, message: 'Bu adresle kayıtlı bir hesap varsa şifre sıfırlama bağlantısı e-posta ile gönderildi.' };
  }

  @RateLimit({ name: 'reset-ip', by: 'ip', limit: 20, windowSeconds: 3600 })
  @Public()
  @Post('reset-password')
  @HttpCode(200)
  async reset(@Body() dto: ResetPasswordDto) {
    await this.identity.resetPassword(dto.token, dto.newPassword);
    return { ok: true };
  }

  /** POST (GET değil): bağlantı önizleyicileri/tarayıcılar belirteci kendiliğinden tüketmesin. */
  @RateLimit({ name: 'verify-ip', by: 'ip', limit: 30, windowSeconds: 3600 })
  @Public()
  @Post('verify-email')
  @HttpCode(200)
  verify(@Body() dto: VerifyEmailDto) {
    return this.identity.verifyEmail(dto.token);
  }

  // ── Oturumlu (her iki hesap türü) ─────────────────────────────────────

  @ApiBearerAuth()
  @AnyAccountKind()
  @Get('security')
  security(@CurrentUser() user: AuthenticatedUser) {
    return this.identity.statusOf(user);
  }

  @RateLimit({ name: 'change-password', by: 'user', limit: 10, windowSeconds: 900 })
  @ApiBearerAuth()
  @AnyAccountKind()
  @Post('change-password')
  @HttpCode(200)
  changePassword(@CurrentUser() user: AuthenticatedUser, @Body() dto: ChangePasswordDto) {
    return this.identity.changePassword(user, dto);
  }

  @RateLimit({ name: 'email-resend', by: 'user', limit: 3, windowSeconds: 3600 })
  @ApiBearerAuth()
  @AnyAccountKind()
  @Post('email/resend')
  @HttpCode(200)
  resend(@CurrentUser() user: AuthenticatedUser, @Ip() ip: string) {
    return this.identity.resendVerification(user, ip);
  }

  @RateLimit({ name: '2fa-setup', by: 'user', limit: 10, windowSeconds: 900 })
  @ApiBearerAuth()
  @AnyAccountKind()
  @Post('2fa/setup')
  @HttpCode(200)
  setup(@CurrentUser() user: AuthenticatedUser, @Body() dto: TwoFactorSetupDto) {
    return this.twoFactor.beginSetup(user, dto.password);
  }

  @RateLimit({ name: '2fa-manage', by: 'user', limit: 20, windowSeconds: 900 })
  @ApiBearerAuth()
  @AnyAccountKind()
  @Post('2fa/enable')
  @HttpCode(200)
  enable(@CurrentUser() user: AuthenticatedUser, @Body() dto: TwoFactorEnableDto) {
    return this.twoFactor.enable(user, dto.code);
  }

  @RateLimit({ name: '2fa-manage', by: 'user', limit: 20, windowSeconds: 900 })
  @ApiBearerAuth()
  @AnyAccountKind()
  @Post('2fa/disable')
  @HttpCode(200)
  async disable(@CurrentUser() user: AuthenticatedUser, @Body() dto: TwoFactorDisableDto) {
    await this.twoFactor.disable(user, dto.password, dto.code);
    return { ok: true };
  }

  @RateLimit({ name: '2fa-manage', by: 'user', limit: 20, windowSeconds: 900 })
  @ApiBearerAuth()
  @AnyAccountKind()
  @Post('2fa/recovery-codes')
  @HttpCode(200)
  recovery(@CurrentUser() user: AuthenticatedUser, @Body() dto: TwoFactorDisableDto) {
    return this.twoFactor.regenerateRecoveryCodes(user, dto.password, dto.code);
  }
}

/** Sistem sahibi: kimlik güvenliği özeti (Platform) ve kullanıcının 2FA'sını sıfırlama. */
@ApiTags('platform')
@ApiBearerAuth()
@NoShop()
@PrimaryOnly()
@Roles(UserRole.OWNER)
@Controller({ path: 'platform/security', version: '1' })
export class PlatformSecurityController {
  constructor(private readonly identity: IdentityService) {}

  @Get()
  overview() {
    return this.identity.platformOverview();
  }

  @Post('users/:userId/reset-2fa')
  @HttpCode(200)
  async reset2fa(@CurrentUser() user: AuthenticatedUser, @Param('userId', ParseUUIDPipe) userId: string) {
    await this.identity.resetTwoFactorByOwner(userId, user);
    return { ok: true };
  }
}
