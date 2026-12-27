import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CreatePurchaseDto } from './dto/create-purchase.dto';
import { QueryPurchaseDto } from './dto/query-purchase.dto';
import { PurchasesService } from './purchases.service';
import { UpdatePurchaseDto } from './dto/update-purchase.dto';
import { ShopScope } from '../../common/shop/shop-access.decorator';
import { CurrentShop } from '../../common/decorators/current-shop.decorator';
import type { ShopAccessInfo } from '../shops/shop-access.service';

@ApiTags('purchases')
@ApiBearerAuth()
@ShopScope('purchases')
@Controller({ path: 'purchases', version: '1' })
export class PurchasesController {
  constructor(private readonly purchasesService: PurchasesService) {}

  // Satın alma & stok girişi çalışanın yetkisindedir.
  // Satın almayı yapan personel oturum sahibinden (token) alınır.
  @Post()
  create(
    @Body() dto: CreatePurchaseDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.purchasesService.create(dto, userId);
  }

  @Get()
  findAll(@Query() query: QueryPurchaseDto) {
    return this.purchasesService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.purchasesService.findOne(id);
  }

  /** Yanlış girilen alımı düzeltir (fiyat, tedarikçi, tarih, not). Geçmiş kârı değiştirdiği için yalnız yönetici. */
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePurchaseDto,
    @CurrentShop() shop: ShopAccessInfo,
  ) {
    if (!shop.isOwner && !shop.isAdmin) {
      throw new ForbiddenException('Kayıtlı alımı yalnız işletme yöneticisi düzeltebilir.');
    }
    return this.purchasesService.update(id, dto);
  }
}
