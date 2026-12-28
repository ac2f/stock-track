import { BadRequestException, Controller, Delete, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TelegramChannel } from './channels/telegram.channel';
import { NotificationsService } from './notifications.service';
import { MorningSummaryService } from './morning-summary.service';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/user-role.enum';
import { ShopScope } from '../../common/shop/shop-access.decorator';
import { can } from '../../common/shop/shop-permissions';
import { CurrentShop } from '../../common/decorators/current-shop.decorator';
import type { ShopAccessInfo } from '../shops/shop-access.service';
import { PrimaryOnly, SyncSkip } from '../sync/sync.decorators';
import { limitOf } from '../../common/utils/limit-of';
import { isTopic } from './enums/notification-topic';

@ApiTags('notifications')
@ApiBearerAuth()
@ShopScope('settings')
@Controller({ path: 'notifications', version: '1' })
export class NotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly telegram: TelegramChannel,
    private readonly morningSummary: MorningSummaryService,
  ) {}

  // Gönderim defteri (uygulama içi bildirim geçmişi).
  @Get()
  list(@Query('limit') limit?: string) {
    return this.notificationsService.list(limitOf(limit, 50, 300));
  }

  /** Defterin büyüklüğü — bakım ekranında gösterilir. */
  @Get('stats')
  stats() {
    return this.notificationsService.stats();
  }

  /**
   * Bildirim defterini temizler. `?olderThanDays=30` yalnızca eskileri siler;
   * parametresiz tümünü boşaltır. Yalnızca gönderim geçmişidir — iş verisi
   * (cari, stok, ödeme) etkilenmez.
   */
  @SyncSkip()
  @Delete()
  clear(@Query('olderThanDays') olderThanDays?: string) {
    // Bozuk bir sayı "hepsini sil" sayılmaz.
    if (olderThanDays && !/^\d{1,5}$/.test(olderThanDays)) throw new BadRequestException('Gün sayısı geçersiz.');
    return this.notificationsService.clear(olderThanDays ? Number(olderThanDays) : undefined);
  }

  /**
   * Telegram'ı "yeniden başlatır": ayarları yeniden okur ve jetonu getMe ile
   * doğrular. Bot adını ve mesajların gideceği sohbet kimliklerini döndürür.
   */
  @Roles(UserRole.OWNER)
  @PrimaryOnly()
  @Post('telegram/reload')
  reloadTelegram() {
    return this.telegram.verify();
  }

  /** Ayarlardaki sohbete (`?topic=corel`: o konunun sohbetine) deneme mesajı. */
  @PrimaryOnly()
  @Post('telegram/test')
  testTelegram(@Query('topic') topic?: string) {
    return this.telegram.sendTest(topic && isTopic(topic) ? topic : null);
  }

  /** Sabah özetinin bugünkü hâli (göndermeden). */
  @Get('morning-summary')
  async previewMorningSummary(@CurrentShop() shop: ShopAccessInfo) {
    // Tedarikçi borcunu yalnız satın alma yetkisi olan görür.
    const supplierDues = shop.isOwner || shop.isAdmin || can(shop.permissions, 'purchases', 'read');
    return { text: await this.morningSummary.build({ supplierDues }) };
  }

  /** Sabah özetini şimdi Telegram'a gönderir. */
  @PrimaryOnly()
  @Post('morning-summary/send')
  async sendMorningSummary() {
    return { text: await this.morningSummary.send() };
  }
}
