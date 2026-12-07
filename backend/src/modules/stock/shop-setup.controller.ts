import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional } from 'class-validator';
import { CurrentShop } from '../../common/decorators/current-shop.decorator';
import { AnyShopMember } from '../../common/shop/shop-access.decorator';
import { ShopAccessInfo } from '../shops/shop-access.service';
import { PrimaryOnly } from '../sync/sync.decorators';
import { ShopSetupService } from './shop-setup.service';

class SetupStepDto {
  @IsIn(['done', 'skip']) action: 'done' | 'skip';
}

class NeverShowDto {
  /** "Bir daha gösterme" kutusu. */
  @IsOptional() @IsBoolean() never?: boolean;
}

/** İlk kurulum sihirbazı (docs/STOK.md § Kurulum sihirbazı). Okumayı her üye yapar; yönetmek işletme yöneticisine aittir. */
@ApiTags('shop-setup')
@ApiBearerAuth()
@AnyShopMember()
@Controller({ path: 'shop-setup', version: '1' })
export class ShopSetupController {
  constructor(private readonly setup: ShopSetupService) {}

  @Get()
  get(@CurrentShop() shop: ShopAccessInfo) {
    return this.setup.get(shop.isAdmin);
  }

  @PrimaryOnly()
  @Post('steps/:step')
  step(@Param('step') step: string, @Body() dto: SetupStepDto, @CurrentShop() shop: ShopAccessInfo) {
    return this.setup.step(step, dto.action, shop.isAdmin || shop.isOwner);
  }

  @PrimaryOnly()
  @Post('finish')
  finish(@CurrentShop() shop: ShopAccessInfo, @Body() dto: NeverShowDto) {
    return this.setup.finish(shop.isAdmin || shop.isOwner, dto?.never === true);
  }

  @PrimaryOnly()
  @Post('dismiss')
  dismiss(@CurrentShop() shop: ShopAccessInfo, @Body() dto: NeverShowDto) {
    return this.setup.dismiss(shop.isAdmin || shop.isOwner, dto?.never === true);
  }

  @PrimaryOnly()
  @Post('reopen')
  reopen(@CurrentShop() shop: ShopAccessInfo) {
    return this.setup.reopen(shop.isAdmin || shop.isOwner);
  }
}
