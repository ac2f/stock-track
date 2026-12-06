import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentShop } from '../../common/decorators/current-shop.decorator';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { AnyShopMember } from '../../common/shop/shop-access.decorator';
import { ShopAccessInfo } from '../shops/shop-access.service';
import { PrimaryOnly } from '../sync/sync.decorators';
import { ChangeRequestsService } from './change-requests.service';
import { QueryChangeRequestsDto } from './dto/change-request.dto';

/** Yönetici ve sistem sahibi işletmenin bütün taleplerini görür; diğer üyeler yalnız kendi açtıklarını. */
const viewerOf = (shop: ShopAccessInfo, user: AuthenticatedUser) => ({
  userId: user.id,
  userName: user.fullName ?? '',
  seesAll: shop.isAdmin || shop.isOwner,
});

/**
 * İşletmenin kendi değişiklik talepleri: durum (bekliyor/onaylandı/reddedildi/geri çekildi),
 * karar notu ve bekleyen talebi geri çekme. Talepler ilgili uçlardan açılır (katalog, işletme
 * profili, ayarlar, logo); burada açılmaz.
 */
@ApiTags('change-requests')
@ApiBearerAuth()
@Controller({ path: 'change-requests', version: '1' })
export class ChangeRequestsController {
  constructor(private readonly requests: ChangeRequestsService) {}

  @AnyShopMember()
  @Get()
  list(
    @CurrentShop() shop: ShopAccessInfo,
    @CurrentUser() user: AuthenticatedUser,
    @Query() q: QueryChangeRequestsDto,
  ) {
    return this.requests.listForShop(shop.shopId, viewerOf(shop, user), { ...q, shopId: shop.shopId });
  }

  /** Bekleyenler (arayüzdeki "Onay bekleyen değişiklik var" bandı). */
  @AnyShopMember()
  @Get('pending')
  async pending(@CurrentShop() shop: ShopAccessInfo, @CurrentUser() user: AuthenticatedUser) {
    const all = await this.requests.pendingForShop(shop.shopId);
    const v = viewerOf(shop, user);
    return v.seesAll ? all : all.filter((r) => r.requestedBy.id === user.id || r.type === 'business_info' || r.type === 'business_logo');
  }

  @AnyShopMember()
  @Get(':id')
  get(
    @CurrentShop() shop: ShopAccessInfo,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.requests.getForShop(id, shop.shopId, viewerOf(shop, user));
  }

  /** Bekleyen logonun önizlemesi (data: URL). */
  @AnyShopMember()
  @Get(':id/attachment')
  async attachment(
    @CurrentShop() shop: ShopAccessInfo,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const a = await this.requests.attachment(id, { shopId: shop.shopId, ...viewerOf(shop, user) });
    return { dataUrl: a ? `data:${a.contentType};base64,${a.data.toString('base64')}` : null };
  }

  @AnyShopMember()
  @PrimaryOnly()
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentShop() shop: ShopAccessInfo,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.requests.cancel(id, shop.shopId, viewerOf(shop, user));
  }
}
