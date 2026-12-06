import { Body, Controller, Get, HttpCode, Ip, Post, Res } from '@nestjs/common';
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
import { AuditService } from '../audit/audit.service';

@ApiTags('auth')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly shopAccess: ShopAccessService,
    private readonly audit: AuditService,
  ) {}

  // Kaba kuvvet denemesine karşı: başarısız denemeler hesap+adres, adres ve hesap başına sayılır (LoginThrottle;
  // doğru parolayla giren sayılmaz → başkası hesabı kilitleyemez). Burada yalnız adres başına istek seli sınırı.
  @RateLimit({ name: 'login-ip', by: 'ip', limit: 300, windowSeconds: 900 })
  @Public()
  @SyncSkip()
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Ip() ip: string, @Res({ passthrough: true }) res: Response) {
    try {
      const result = await this.authService.login(dto, ip);
      // Denetim: giriş (kayıt başarısız olsa da giriş bozulmaz).
      await this.audit.record({
        action: 'login',
        entity: 'auth',
        entityId: result.user.id,
        shopId: null,
        summary: 'Oturum açıldı',
        actor: { userId: result.user.id, name: result.user.fullName, role: result.user.role === 'owner' ? 'owner' : 'member' },
      });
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

  @RateLimit({ name: 'refresh-ip', by: 'ip', limit: 300, windowSeconds: 900 })
  @Public()
  @SyncSkip()
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body() dto: RefreshDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  /** Oturumdaki kullanıcı ve girebildiği dükkânlar (izinleriyle). */
  @ApiBearerAuth()
  @NoShop()
  @Get('me')
  async me(@CurrentUser() user: AuthenticatedUser) {
    return { ...user, shops: await this.shopAccess.listFor(user) };
  }
}
