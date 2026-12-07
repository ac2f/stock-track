import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { CurrentShop } from '../../common/decorators/current-shop.decorator';
import { AnyShopMember } from '../../common/shop/shop-access.decorator';
import { ShopAccessInfo } from '../shops/shop-access.service';
import { PrimaryOnly } from '../sync/sync.decorators';
import { ShopSetupService } from './shop-setup.service';

class SetupStepDto {
  @IsIn(['done', 'skip']) action: 'done' | 'skip';
}

/** İlk kurulum sihirbazı (docs/STOK.md § Kurulum sihirbazı). Okumayı her üye yapar; yönetmek işletme yöneticisine aittir. */
@ApiTags('shop-setup')
@ApiBearerAuth()
@AnyShopMember()
@Controller({ path: 'shop-setup', version: '1' })
export class ShopSetupController {
  constructor(private readonly setup: ShopSetupService) {}

  @Get()
  get() {
    return this.setup.get();
  }

  @PrimaryOnly()
  @Post('steps/:step')
  step(@Param('step') step: string, @Body() dto: SetupStepDto, @CurrentShop() shop: ShopAccessInfo) {
    return this.setup.step(step, dto.action, shop.isAdmin || shop.isOwner);
  }

  @PrimaryOnly()
  @Post('finish')
  finish(@CurrentShop() shop: ShopAccessInfo) {
    return this.setup.finish(shop.isAdmin || shop.isOwner);
  }

  @PrimaryOnly()
  @Post('dismiss')
  dismiss(@CurrentShop() shop: ShopAccessInfo) {
    return this.setup.dismiss(shop.isAdmin || shop.isOwner);
  }

  @PrimaryOnly()
  @Post('reopen')
  reopen(@CurrentShop() shop: ShopAccessInfo) {
    return this.setup.reopen(shop.isAdmin || shop.isOwner);
  }
}
