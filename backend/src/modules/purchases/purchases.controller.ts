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
import { UndoPurchaseDto } from './dto/undo-purchase.dto';
import { UpdatePurchaseDto } from './dto/update-purchase.dto';
import { PurchaseUndoService } from './purchase-undo.service';
import { ShopScope } from '../../common/shop/shop-access.decorator';
import { CurrentShop } from '../../common/decorators/current-shop.decorator';
import type { ShopAccessInfo } from '../shops/shop-access.service';

/** Geçmiş kârı ve stoğu değiştirdiği için yalnız yönetici. */
function assertManager(shop: ShopAccessInfo): void {
  if (!shop.isOwner && !shop.isAdmin) {
    throw new ForbiddenException('Kayıtlı alımı yalnız işletme yöneticisi düzeltebilir.');
  }
}

@ApiTags('purchases')
@ApiBearerAuth()
@ShopScope('purchases')
@Controller({ path: 'purchases', version: '1' })
export class PurchasesController {
  constructor(
    private readonly purchasesService: PurchasesService,
    private readonly undoService: PurchaseUndoService,
  ) {}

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
    assertManager(shop);
    return this.purchasesService.update(id, dto);
  }

  /** Alım geri alınırsa ne kadarı stoktan çıkar, ne kadarı kullanılmış? Hiçbir şey değiştirmez. */
  @Get(':id/undo')
  undoPreview(@Param('id', ParseUUIDPipe) id: string, @CurrentShop() shop: ShopAccessInfo) {
    assertManager(shop);
    return this.undoService.preview(id);
  }

  /** Alımı geri alır: gelen mal stoktan çıkar, alım listeden kalkar; kullanılmış malın alımı durur. */
  @Post(':id/undo')
  undo(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UndoPurchaseDto,
    @CurrentShop() shop: ShopAccessInfo,
  ) {
    assertManager(shop);
    return this.undoService.undo(id, dto.expected);
  }
}
