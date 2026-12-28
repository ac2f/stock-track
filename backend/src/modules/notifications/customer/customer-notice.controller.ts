import { Body, Controller, Delete, ForbiddenException, Get, Header, HttpCode, Post, Put, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { limitOf } from '../../../common/utils/limit-of';
import { RateLimit } from '../../../common/cache/rate-limit';
import { CurrentShop } from '../../../common/decorators/current-shop.decorator';
import { AuthenticatedUser, CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../../common/enums/user-role.enum';
import { AnyShopMember, NoShop } from '../../../common/shop/shop-access.decorator';
import type { ShopModule } from '../../../common/shop/shop-permissions';
import { ShopContext } from '../../../common/shop/shop-context';
import type { ShopAccessInfo } from '../../shops/shop-access.service';
import { PrimaryOnly, SyncSkip } from '../../sync/sync.decorators';
import { SaveMatrixDto, SaveWhatsappDto, TestNoticeDto } from './customer-notice.dto';
import { CustomerNoticeService } from './customer-notice.service';
import { unsubscribePage } from './unsubscribe-page';

const isAdmin = (s: ShopAccessInfo) => s.isAdmin || s.isOwner;

function assertAdmin(s: ShopAccessInfo): void {
  if (!isAdmin(s)) throw new ForbiddenException('Müşteri bildirimlerini yalnızca işletme yöneticisi yönetir.');
}

/**
 * Müşteri bildirimi ayarları: tür × kanal matrisi, WhatsApp Business kimliği, gönderim günlüğü, örnek gönderim.
 * Hepsi YALNIZ işletme yöneticisine (ya da sistem sahibine) açıktır: çalışana "ayarlar" izni verilmiş olsa bile 403
 * (matris ve kimlik işletme adına müşteriye mesaj göndermeyi belirler). Yazan uçlar yalnız merkezde (@PrimaryOnly).
 */
@ApiTags('customer-notices')
@ApiBearerAuth()
@AnyShopMember()
@Controller({ path: 'customer-notices', version: '1' })
export class CustomerNoticeController {
  constructor(private readonly notices: CustomerNoticeService) {}

  @Get('matrix')
  matrix(@CurrentShop() shop: ShopAccessInfo) {
    assertAdmin(shop);
    return this.notices.matrix();
  }

  @PrimaryOnly()
  @SyncSkip()
  @Put('matrix')
  async saveMatrix(@CurrentShop() shop: ShopAccessInfo, @Body() dto: SaveMatrixDto) {
    assertAdmin(shop);
    await this.notices.saveMatrix(dto.items);
    return this.notices.matrix();
  }

  @Get('log')
  log(@CurrentShop() shop: ShopAccessInfo, @Query('limit') limit?: string, @Query('status') status?: string) {
    assertAdmin(shop);
    return this.notices.log({ limit: limitOf(limit, 100, 300), status });
  }

  /** Kimlik durumu: jeton ASLA dönmez (yalnız tanımlı mı, son 4 hane ipucu). */
  @Get('whatsapp')
  whatsapp(@CurrentShop() shop: ShopAccessInfo) {
    assertAdmin(shop);
    return this.notices.channelStatus(ShopContext.requireShopId());
  }

  @PrimaryOnly()
  @SyncSkip()
  @RateLimit({ name: 'notice-wa-config', by: 'user', limit: 10, windowSeconds: 3600 })
  @Put('whatsapp')
  async saveWhatsapp(@CurrentShop() shop: ShopAccessInfo, @Body() dto: SaveWhatsappDto) {
    assertAdmin(shop);
    await this.notices.saveWhatsappConfig(dto);
    return this.notices.channelStatus(ShopContext.requireShopId());
  }

  @PrimaryOnly()
  @SyncSkip()
  @Delete('whatsapp')
  async removeWhatsapp(@CurrentShop() shop: ShopAccessInfo) {
    assertAdmin(shop);
    await this.notices.removeWhatsappConfig();
    return this.notices.channelStatus(ShopContext.requireShopId());
  }

  @PrimaryOnly()
  @SyncSkip()
  @RateLimit({ name: 'notice-test', by: 'user', limit: 10, windowSeconds: 3600 })
  @Post('test')
  @HttpCode(200)
  test(@CurrentShop() shop: ShopAccessInfo, @CurrentUser() user: AuthenticatedUser, @Body() dto: TestNoticeDto) {
    assertAdmin(shop);
    return this.notices.sendTest(user.id, dto.type, dto.channel, dto.to);
  }

  /**
   * Elle gönderim yedeği: iş/teklif için hazır metinli wa.me bağlantısı. WhatsApp kimliği gerekmez. İlgili
   * alanın (teklifler / iş kuyruğu) okuma izni olan her üye kullanabilir.
   */
  @Get('wa-link')
  waLink(
    @CurrentShop() shop: ShopAccessInfo,
    @Query('relatedType') relatedType: string,
    @Query('relatedId') relatedId: string,
    @Query('type') type?: string,
  ) {
    const module: ShopModule = relatedType === 'quote' ? 'quotes' : 'processing';
    if (!isAdmin(shop) && !shop.permissions[module]?.read) throw new ForbiddenException('Bu kayda erişim izniniz yok.');
    return this.notices.waLink(relatedType, relatedId, type);
  }
}

/**
 * Oturumsuz vazgeçme bağlantısı (e-postadaki). İmzalı jeton müşteri ve kanalı belirler; tek tıkla kapatır (GET), POST
 * ise RFC 8058 "tek tıkla" ve "geri al" içindir. Jeton tahmin edilemez; yanıt yalnız işletme adını içerir. Hız sınırlı.
 */
@ApiTags('customer-notices')
@Controller({ path: 'notice', version: '1' })
export class CustomerNoticePublicController {
  constructor(private readonly notices: CustomerNoticeService) {}

  @Public()
  @PrimaryOnly()
  @SyncSkip()
  @RateLimit({ name: 'notice-unsub', by: 'ip', limit: 60, windowSeconds: 3600 })
  @Get('unsubscribe')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'")
  @Header('Referrer-Policy', 'no-referrer')
  async unsubscribe(@Query('t') token: string, @Res({ passthrough: true }) res: Response): Promise<string> {
    const r = await this.notices.unsubscribe(String(token ?? ''));
    if (!r) {
      res.status(400);
      return unsubscribePage({ kind: 'invalid' });
    }
    return unsubscribePage({ kind: 'done', shopName: r.shopName, target: r.target, token: String(token) });
  }

  /** E-posta istemcilerinin tek tıkla vazgeçmesi (List-Unsubscribe-Post) ve sayfadaki "geri al" düğmesi. */
  @Public()
  @PrimaryOnly()
  @SyncSkip()
  @RateLimit({ name: 'notice-unsub', by: 'ip', limit: 60, windowSeconds: 3600 })
  @Post('unsubscribe')
  @HttpCode(200)
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'")
  async post(@Query('t') token: string, @Body() body: { undo?: string } | undefined, @Res({ passthrough: true }) res: Response): Promise<string> {
    const undo = body?.undo === '1';
    const r = await this.notices.unsubscribe(String(token ?? ''), undo);
    if (!r) {
      res.status(400);
      return unsubscribePage({ kind: 'invalid' });
    }
    return undo
      ? unsubscribePage({ kind: 'resubscribed', shopName: r.shopName, target: r.target, token: String(token) })
      : unsubscribePage({ kind: 'done', shopName: r.shopName, target: r.target, token: String(token) });
  }
}


/** Platform (yalnız sistem sahibi): e-posta (SMTP) ve genel WhatsApp kimliği yapılandırıldı mı? Gizli değer dönmez. */
@ApiTags('platform')
@ApiBearerAuth()
@NoShop()
@PrimaryOnly()
@Roles(UserRole.OWNER)
@Controller({ path: 'platform/notification-channels', version: '1' })
export class NotificationChannelsController {
  constructor(private readonly notices: CustomerNoticeService) {}

  @Get()
  status() {
    return this.notices.platformStatus();
  }
}
