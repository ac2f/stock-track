import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { NoShop } from '../../common/shop/shop-access.decorator';
import { ShopsService } from '../shops/shops.service';
import { SyncSkip } from '../sync/sync.decorators';
import { AccountService } from './account.service';
import { CreateBranchDto } from './dto/licensing.dto';
import { SessionsService } from './sessions.service';

/** İşletme tarafı: kalan haklar, şube açma, işletmenin cihaz oturumları (yönetici). */
@ApiTags('account')
@ApiBearerAuth()
@NoShop()
@Controller({ path: 'shops/:shopId', version: '1' })
export class AccountController {
  constructor(
    private readonly account: AccountService,
    private readonly shops: ShopsService,
  ) {}

  @Get('account')
  limits(@CurrentUser() user: AuthenticatedUser, @Param('shopId', ParseUUIDPipe) shopId: string) {
    return this.account.accountOf(user, shopId);
  }

  /** Ekleme ekranlarındaki "hak kaldı / limit doldu" açıklaması için (her üye). */
  @Get('usage')
  usage(@CurrentUser() user: AuthenticatedUser, @Param('shopId', ParseUUIDPipe) shopId: string) {
    return this.account.usageOf(user, shopId);
  }

  @Post('branches')
  createBranch(
    @CurrentUser() user: AuthenticatedUser,
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Body() dto: CreateBranchDto,
  ) {
    return this.shops.createBranch(user, shopId, dto);
  }

  @Get('sessions')
  sessions(@CurrentUser() user: AuthenticatedUser, @Param('shopId', ParseUUIDPipe) shopId: string) {
    return this.account.groupSessions(user, shopId, user.sessionId ?? null);
  }

  @Delete('sessions/:sessionId')
  @HttpCode(200)
  async revoke(
    @CurrentUser() user: AuthenticatedUser,
    @Param('shopId', ParseUUIDPipe) shopId: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ) {
    await this.account.revokeGroupSession(user, shopId, sessionId);
    return { ok: true };
  }
}

/** Kullanıcının kendi cihazları (Cihazlarım). */
@ApiTags('auth')
@ApiBearerAuth()
@NoShop()
@SyncSkip()
@Controller({ path: 'auth/sessions', version: '1' })
export class MySessionsController {
  constructor(private readonly sessions: SessionsService) {}

  @Get()
  mine(@CurrentUser() user: AuthenticatedUser) {
    return this.sessions.listMine(user.id, user.sessionId ?? null);
  }

  /** Bu cihaz dışındaki bütün oturumlarım. */
  @Delete()
  @HttpCode(200)
  async revokeOthers(@CurrentUser() user: AuthenticatedUser) {
    return { revoked: await this.sessions.revokeOwnOthers(user.id, user.sessionId ?? null) };
  }

  @Delete(':sessionId')
  @HttpCode(200)
  async revoke(@CurrentUser() user: AuthenticatedUser, @Param('sessionId', ParseUUIDPipe) sessionId: string) {
    await this.sessions.revokeOwn(sessionId, user.id, 'self');
    return { ok: true };
  }
}
