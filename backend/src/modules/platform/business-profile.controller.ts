import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { PrimaryOnly } from '../sync/sync.decorators';
import { CurrentShop } from '../../common/decorators/current-shop.decorator';
import { AnyShopMember, ShopScope } from '../../common/shop/shop-access.decorator';
import { ShopAccessInfo } from '../shops/shop-access.service';
import { BusinessProfileService } from './business-profile.service';
import { UpdateBusinessProfileDto } from './dto/platform.dto';

/**
 * İşletmenin kendi profili: iletişim, il/ilçe, iş kolları, rehber ve paylaşım
 * tercihleri. Okumayı her üye yapar; değiştirmek "Dükkân ayarları" yazma izni ister.
 */
@ApiTags('business-profile')
@ApiBearerAuth()
@ShopScope('settings')
@Controller({ path: 'business-profile', version: '1' })
export class BusinessProfileController {
  constructor(private readonly profile: BusinessProfileService) {}

  @AnyShopMember()
  @Get()
  async get(@CurrentShop() shop: ShopAccessInfo) {
    return this.profile.withPending(await this.profile.get(shop.shopId));
  }

  /**
   * Kimlik/iletişim/adres alanları sistem sahibi onayına gider (sahip hariç); tercihler (rehber,
   * paylaşım, iş kolu, katalog kipi) anında uygulanır. Yanıttaki `pendingChange` bekleyen talebi gösterir.
   */
  @PrimaryOnly()
  @Patch()
  update(
    @CurrentShop() shop: ShopAccessInfo,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateBusinessProfileDto,
  ) {
    return this.profile.updateWithApproval(
      shop.shopId,
      dto,
      { id: user.id, name: user.fullName ?? '' },
      { canManage: shop.isAdmin || shop.isOwner, isOwner: shop.isOwner },
    );
  }
}
