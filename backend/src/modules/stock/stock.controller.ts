import { Body, Controller, ForbiddenException, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { CurrentShop } from '../../common/decorators/current-shop.decorator';
import { ShopScope } from '../../common/shop/shop-access.decorator';
import { ShopAccessInfo } from '../shops/shop-access.service';
import {
  AddCountLineDto,
  CreateStockCountDto,
  QueryMovementsDto,
  ApproveCountDto,
  SaveCountLinesDto,
} from './dto/stock.dto';
import { CountActor, StockCountsService } from './stock-counts.service';
import { OwnerMaterialsService } from './owner-materials.service';
import { QueryStockHistoryDto, RemoveEntryDto } from './dto/stock-history.dto';
import { StockEntryRemovalService } from './stock-entry-removal.service';
import { StockHistoryService } from './stock-history.service';
import { StockLedgerService } from './stock-ledger.service';

const actorOf = (shop: ShopAccessInfo, user: AuthenticatedUser): CountActor => ({
  userId: user.id,
  isAdmin: shop.isAdmin || shop.isOwner,
});

function assertManager(shop: ShopAccessInfo): void {
  if (!shop.isOwner && !shop.isAdmin) throw new ForbiddenException('Stok girişini yalnız işletme yöneticisi silebilir.');
}

/** Stok hareket defteri ve stok sayımı (docs/STOK.md). Okuma/yazma izni "Stok ve depo" alanından. */
@ApiTags('stock')
@ApiBearerAuth()
@ShopScope('stock')
@Controller({ path: 'stock', version: '1' })
export class StockController {
  constructor(
    private readonly ledger: StockLedgerService,
    private readonly counts: StockCountsService,
    private readonly owners: OwnerMaterialsService,
    private readonly history: StockHistoryService,
    private readonly removal: StockEntryRemovalService,
  ) {}

  @Get('movements')
  movements(@Query() q: QueryMovementsDto) {
    return this.ledger.list(q);
  }

  @Get('movements/export')
  async export(@Query() q: QueryMovementsDto, @Res({ passthrough: true }) res: Response) {
    const csv = await this.ledger.csv(q);
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="stok-hareketleri.csv"',
    });
    return csv;
  }

  /** Ne girdi, ne kesildi, ne satıldı; gün gün, müşterisi ve teklifiyle. */
  @Get('history')
  stockHistory(@Query() q: QueryStockHistoryDto) {
    return this.history.list(q);
  }

  /** Giriş silinirse ne kadarı stoktan çıkar? Hiçbir şey değiştirmez. */
  @Get('entries/:id/removal')
  removalPreview(@Param('id', ParseUUIDPipe) id: string, @CurrentShop() shop: ShopAccessInfo) {
    assertManager(shop);
    return this.removal.preview(id);
  }

  /** Yanlış girişi siler: kullanılmamış mal stoktan çıkar, alımla girdiyse alım da düzelir. */
  @Post('entries/:id/removal')
  @HttpCode(200)
  removeEntry(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RemoveEntryDto, @CurrentShop() shop: ShopAccessInfo) {
    assertManager(shop);
    return this.removal.remove(id, dto.expected);
  }

  /** Müşterinin sizdeki malzemesi: kalan ve hareketler (tutar yok). */
  @Get('owners/:customerId/materials')
  ownerMaterials(@Param('customerId', ParseUUIDPipe) customerId: string) {
    return this.owners.forCustomer(customerId);
  }

  @Get('counts')
  listCounts() {
    return this.counts.list();
  }

  @Post('counts')
  createCount(@Body() dto: CreateStockCountDto, @CurrentShop() shop: ShopAccessInfo, @CurrentUser() user: AuthenticatedUser) {
    return this.counts.create(dto, actorOf(shop, user));
  }

  @Get('counts/:id')
  getCount(@Param('id', ParseUUIDPipe) id: string) {
    return this.counts.get(id);
  }

  @Put('counts/:id/lines')
  saveLines(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveCountLinesDto,
    @CurrentShop() shop: ShopAccessInfo,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.counts.saveLines(id, dto, actorOf(shop, user));
  }

  @Post('counts/:id/lines')
  addLine(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddCountLineDto,
    @CurrentShop() shop: ShopAccessInfo,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.counts.addLine(id, dto, actorOf(shop, user));
  }

  /** Onay yalnız işletme yöneticisi/sistem sahibi: fark hareketleri bu çağrıda yazılır. */
  @Post('counts/:id/approve')
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApproveCountDto,
    @CurrentShop() shop: ShopAccessInfo,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.counts.approve(id, actorOf(shop, user), dto?.seen);
  }

  @Post('counts/:id/cancel')
  async cancel(@Param('id', ParseUUIDPipe) id: string) {
    await this.counts.cancel(id);
    return { cancelled: true };
  }
}
