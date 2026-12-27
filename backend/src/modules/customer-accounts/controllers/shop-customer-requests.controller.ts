import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Res, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { RateLimit } from '../../../common/cache/rate-limit';
import { AuthenticatedUser, CurrentUser } from '../../../common/decorators/current-user.decorator';
import { ShopAccess, ShopFeatureRequired, ShopScope } from '../../../common/shop/shop-access.decorator';
import { PrimaryOnly } from '../../sync/sync.decorators';
import { contentDisposition } from '../../../common/files/upload-check.util';
import { ApproveLinkDto, ConvertRequestDto, DeclineRequestDto, InviteLinkDto, LinkMaterialsDto, QueryShopRequestsDto } from '../dto/customer-account.dto';
import { ShopCustomerRequestsService } from '../services/shop-customer-requests.service';

/**
 * İşletme tarafı "Gelen talepler" ve hesap bağlama. Yetki: teklif modülü (talepler) ve müşteri modülü
 * (cari bağı); özellik anahtarı `customerRequests` kapalıysa tümü kapanır. Yalnız merkezde.
 */
@ApiTags('customer-requests')
@ApiBearerAuth()
@ShopScope('quotes')
@ShopFeatureRequired('customerRequests')
@PrimaryOnly()
@Controller({ path: 'customer-requests', version: '1' })
export class ShopCustomerRequestsController {
  constructor(private readonly svc: ShopCustomerRequestsService) {}

  @ShopAccess('quotes', 'read')
  @Get()
  list(@Query() q: QueryShopRequestsDto) {
    return this.svc.list(q);
  }

  /** Menü rozeti: yeni talep ve bağlanma isteği sayısı. */
  @ShopAccess('quotes', 'read')
  @Get('summary')
  summary() {
    return this.svc.summary();
  }

  /** Müşterilerin teklif yanıtları (onay/ret/revizyon) akışı. */
  @ShopAccess('quotes', 'read')
  @Get('activity')
  activity() {
    return this.svc.activity();
  }

  @ShopAccess('customers', 'read')
  @Get('links')
  links() {
    return this.svc.links();
  }

  @ShopAccess('quotes', 'read')
  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.svc.get(id);
  }

  @ShopAccess('quotes', 'read')
  @Get(':id/attachments/:attId')
  async attachment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('attId', ParseUUIDPipe) attId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const f = await this.svc.attachmentFile(id, attId);
    res.set({
      'Content-Type': f.mimeType,
      'Content-Disposition': contentDisposition(f.fileName),
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
    return new StreamableFile(f.data);
  }

  @ShopAccess('quotes', 'write')
  @Post(':id/decline')
  @HttpCode(200)
  decline(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DeclineRequestDto) {
    return this.svc.decline(id, dto.reason);
  }

  /** Tek tıkla teklif taslağı: müşteri kaydı telefonla eşleşir ya da açılır. */
  @ShopAccess('quotes', 'write')
  @Post(':id/convert')
  convert(@Param('id', ParseUUIDPipe) id: string, @Body() body: ConvertRequestDto, @CurrentUser() u: AuthenticatedUser) {
    return this.svc.convert(id, u.id, body.customerId);
  }

  // ── Hesap bağlama (cari) ───────────────────────────────────────────

  /** Müşteri kaydı için davet kodu üretir (müşteri panelinde girilir). */
  @ShopAccess('customers', 'write')
  @RateLimit({ name: 'cust-invite-gen', by: 'shop', limit: 100, windowSeconds: 86_400 })
  @Post('links/invite')
  invite(@Body() dto: InviteLinkDto, @CurrentUser() u: AuthenticatedUser) {
    return this.svc.invite(dto.customerId, u.id);
  }

  @ShopAccess('customers', 'write')
  @Post('links/:id/approve')
  @HttpCode(200)
  approve(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ApproveLinkDto, @CurrentUser() u: AuthenticatedUser) {
    return this.svc.approve(id, dto.customerId, u.id);
  }

  @ShopAccess('customers', 'write')
  @Post('links/:id/decline')
  @HttpCode(200)
  declineLink(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthenticatedUser) {
    return this.svc.declineLink(id, u.id);
  }

  /** Müşteri kendi panelinde sizdeki malzemesini görsün mü? */
  @ShopAccess('customers', 'write')
  @Post('links/:id/materials')
  @HttpCode(200)
  showMaterials(@Param('id', ParseUUIDPipe) id: string, @Body() dto: LinkMaterialsDto) {
    return this.svc.showMaterials(id, dto.show);
  }

  @ShopAccess('customers', 'write')
  @Post('links/:id/revoke')
  @HttpCode(200)
  revoke(@Param('id', ParseUUIDPipe) id: string) {
    return this.svc.revoke(id);
  }
}
