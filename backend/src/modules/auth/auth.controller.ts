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

@ApiTags('auth')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly shopAccess: ShopAccessService,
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
      return await this.authService.login(dto, ip, userAgent);
    } catch (err) {
      if (err instanceof LoginLimitedException) res.setHeader('Retry-After', String(err.retryAfter));
      throw err;
    }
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
    if (user.kind === 'customer') return { ...user, shops: [] };
    return { ...user, shops: await this.shopAccess.listFor(user) };
  }
}
