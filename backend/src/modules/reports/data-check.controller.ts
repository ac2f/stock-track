import { Body, Controller, ForbiddenException, Get, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsUUID } from 'class-validator';
import { CurrentShop } from '../../common/decorators/current-shop.decorator';
import { ShopScope } from '../../common/shop/shop-access.decorator';
import type { ShopAccessInfo } from '../shops/shop-access.service';
import { DataCheckService } from './services/data-check.service';

class ReleaseBankDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(200)
  @IsUUID('4', { each: true })
  ids: string[];
}

/** Raporlar › Veri kontrolü: eski hatalardan kalmış olabilecek tutarsızlıklar (yalnız işletme yöneticisi). */
@ApiTags('reports')
@ApiBearerAuth()
@ShopScope('reports')
@Controller({ path: 'data-check', version: '1' })
export class DataCheckController {
  constructor(private readonly service: DataCheckService) {}

  @Get()
  check(@CurrentShop() shop: ShopAccessInfo) {
    this.assertManager(shop);
    return this.service.check();
  }

  @Post('release-bank')
  @HttpCode(200)
  releaseBank(@CurrentShop() shop: ShopAccessInfo, @Body() dto: ReleaseBankDto) {
    this.assertManager(shop);
    return this.service.releaseBank(dto.ids);
  }

  @Post('erase-traces')
  @HttpCode(200)
  eraseTraces(@CurrentShop() shop: ShopAccessInfo) {
    this.assertManager(shop);
    return this.service.eraseTraces();
  }

  private assertManager(shop: ShopAccessInfo): void {
    if (!shop.isOwner && !shop.isAdmin) throw new ForbiddenException('Veri kontrolünü yalnız işletme yöneticisi açabilir.');
  }
}
