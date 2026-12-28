import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, Res } from '@nestjs/common';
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
import { StockLedgerService } from './stock-ledger.service';

const actorOf = (shop: ShopAccessInfo, user: AuthenticatedUser): CountActor => ({
  userId: user.id,
  isAdmin: shop.isAdmin || shop.isOwner,
});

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
