import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';
import { CreateSupplierPaymentDto } from './dto/supplier-payment.dto';
import { SupplierAccountsService } from './supplier-accounts.service';
import { Supplier } from './entities/supplier.entity';
import { can } from '../field/field-access';
import { SuppliersService } from './suppliers.service';
import { CurrentShop } from '../../common/decorators/current-shop.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { ShopAccessInfo } from '../shops/shop-access.service';
import { AnyShopMember, ShopScope } from '../../common/shop/shop-access.decorator';

/** Formlar tedarikçiyi adıyla seçer; iletişim, vergi no ve not yalnız satın alma yetkisi olana gider. */
function supplierView(s: Supplier, shop: ShopAccessInfo): Partial<Supplier> {
  if (can(shop, 'purchases', 'read')) return s;
  return { id: s.id, shopId: s.shopId, name: s.name, isActive: s.isActive, linkedShopId: s.linkedShopId };
}

@ApiTags('suppliers')
@ApiBearerAuth()
@ShopScope('purchases')
@Controller({ path: 'suppliers', version: '1' })
export class SuppliersController {
  constructor(
    private readonly suppliersService: SuppliersService,
    private readonly accounts: SupplierAccountsService,
  ) {}

  // Tedarikçi tanımlamak Sahip yetkisidir.
  @Post()
  create(@Body() dto: CreateSupplierDto) {
    return this.suppliersService.create(dto);
  }

  @AnyShopMember()
  @Get()
  async findAll(@CurrentShop() shop: ShopAccessInfo, @Query('search') search?: string) {
    return (await this.suppliersService.findAll(search)).map((s) => supplierView(s, shop));
  }

  /** Tedarikçilere borçlar (satın alma yetkisiyle; `:id` ucundan önce durmalı). */
  @Get('accounts')
  listAccounts() {
    return this.accounts.accounts();
  }

  @Get(':id/statement')
  statement(@Param('id', ParseUUIDPipe) id: string) {
    return this.accounts.statement(id);
  }

  @Post(':id/opening')
  setOpening(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateSupplierPaymentDto, @CurrentUser('id') userId: string) {
    return this.accounts.setOpening(id, dto, userId);
  }

  @Post(':id/payments')
  pay(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateSupplierPaymentDto, @CurrentUser('id') userId: string) {
    return this.accounts.pay(id, dto, userId);
  }

  /** Yanlış yazılan ödemeyi ya da açılış borcunu siler; borç yeniden hesaplanır. Yalnız yönetici. */
  @Delete(':id/payments/:pid')
  removePayment(@Param('id', ParseUUIDPipe) id: string, @Param('pid', ParseUUIDPipe) pid: string, @CurrentShop() shop: ShopAccessInfo) {
    if (!shop.isOwner && !shop.isAdmin) throw new ForbiddenException('Hesap kaydını yalnız işletme yöneticisi silebilir.');
    return this.accounts.removePayment(id, pid);
  }

  @AnyShopMember()
  @Get(':id')
  async findOne(@CurrentShop() shop: ShopAccessInfo, @Param('id', ParseUUIDPipe) id: string) {
    return supplierView(await this.suppliersService.findOne(id), shop);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSupplierDto,
  ) {
    return this.suppliersService.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.suppliersService.remove(id);
  }
}
