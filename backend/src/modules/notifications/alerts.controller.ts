import { Body, Controller, Delete, Get, Headers, HttpCode, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentShop } from '../../common/decorators/current-shop.decorator';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { AnyShopMember, ShopAccess } from '../../common/shop/shop-access.decorator';
import type { ShopAccessInfo } from '../shops/shop-access.service';
import { PrimaryOnly, SyncSkip } from '../sync/sync.decorators';
import { AlertsService } from './alerts.service';
import { PushService } from './push/push.service';

class PushSubscriptionDto {
  @IsString()
  @MaxLength(600)
  endpoint: string;

  @IsString()
  @MaxLength(200)
  p256dh: string;

  @IsString()
  @MaxLength(100)
  auth: string;
}

class PushEndpointDto {
  @IsString()
  @MaxLength(600)
  endpoint: string;
}

class UpdateAlertsDto {
  /** Olay → { app, telegram }; verilmeyen olay değişmez. */
  @IsOptional()
  @IsObject()
  prefs?: Record<string, { app?: boolean; telegram?: boolean }>;
}

/** İşletmeye gelen olaylar: 🔔 kutusu, hangi olayın nereye gideceği ve telefon bildirimi. */
@ApiTags('alerts')
@ApiBearerAuth()
@AnyShopMember()
@Controller({ path: 'alerts', version: '1' })
export class AlertsController {
  constructor(
    private readonly alerts: AlertsService,
    private readonly push: PushService,
  ) {}

  @Get()
  inbox(@CurrentShop() shop: ShopAccessInfo, @CurrentUser() user: AuthenticatedUser) {
    return this.alerts.inbox(shop, user.id);
  }

  @SyncSkip()
  @Post('read')
  @HttpCode(204)
  read(@CurrentShop() shop: ShopAccessInfo, @CurrentUser() user: AuthenticatedUser): Promise<void> {
    return this.alerts.markRead(shop.shopId, user.id);
  }

  @ShopAccess('settings', 'read')
  @Get('prefs')
  prefs() {
    return this.alerts.prefs();
  }

  @ShopAccess('settings', 'write')
  @Put('prefs')
  updatePrefs(@Body() dto: UpdateAlertsDto) {
    return this.alerts.updatePrefs(dto.prefs ?? {});
  }

  @Get('push')
  async pushState(@CurrentShop() shop: ShopAccessInfo, @CurrentUser() user: AuthenticatedUser, @Query('endpoint') endpoint?: string) {
    return { key: await this.push.publicKey(), on: !!endpoint && (await this.push.has(shop.shopId, user.id, endpoint)) };
  }

  @PrimaryOnly()
  @Post('push')
  @HttpCode(204)
  subscribe(
    @CurrentShop() shop: ShopAccessInfo,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: PushSubscriptionDto,
    @Headers('origin') origin?: string,
  ): Promise<void> {
    return this.push.subscribe(shop.shopId, user, dto, origin);
  }

  @PrimaryOnly()
  @Post('push/touch')
  @HttpCode(204)
  touch(@CurrentUser() user: AuthenticatedUser, @Body() dto: PushSubscriptionDto): Promise<void> {
    return this.push.touch(user, dto);
  }

  @PrimaryOnly()
  @Post('push/test')
  async test(@CurrentShop() shop: ShopAccessInfo, @CurrentUser() user: AuthenticatedUser) {
    return { devices: await this.push.send(shop.shopId, { title: 'Deneme bildirimi', body: `${shop.shopName} bildirimleri bu cihaza gelecek.` }, user.id) };
  }

  @PrimaryOnly()
  @Delete('push')
  @HttpCode(204)
  unsubscribe(@CurrentShop() shop: ShopAccessInfo, @CurrentUser() user: AuthenticatedUser, @Body() dto: PushEndpointDto): Promise<void> {
    return this.push.unsubscribe(shop.shopId, user.id, dto.endpoint);
  }
}
