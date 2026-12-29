import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CreateBankAccountDto } from './dto/create-bank-account.dto';
import { UpdateBankAccountDto } from './dto/update-bank-account.dto';
import { BankAccount } from './entities/bank-account.entity';
import { CurrentShop } from '../../common/decorators/current-shop.decorator';
import { can } from '../field/field-access';
import type { ShopAccessInfo } from '../shops/shop-access.service';
import { BankAccountsService } from './bank-accounts.service';
import { AnyShopMember, ShopScope } from '../../common/shop/shop-access.decorator';

/** Formlar hesabı adıyla seçer; IBAN ve hesap no yalnız banka ya da tahsilat yetkisi olana gider. */
function accountView(a: BankAccount, shop: ShopAccessInfo): Partial<BankAccount> {
  if (can(shop, 'banking', 'read') || can(shop, 'payments', 'read')) return a;
  return { id: a.id, shopId: a.shopId, bankName: a.bankName, accountName: a.accountName, currency: a.currency, isActive: a.isActive };
}

@ApiTags('bank-accounts')
@ApiBearerAuth()
@ShopScope('banking')
@Controller({ path: 'bank-accounts', version: '1' })
export class BankAccountsController {
  constructor(private readonly bankAccountsService: BankAccountsService) {}

  // Banka hesabı tanımı mali bir ayardır → yalnızca Sahip.
  @Post()
  create(@Body() dto: CreateBankAccountDto) {
    return this.bankAccountsService.create(dto);
  }

  // Çalışan da havale tahsilatı kaydederken listelemeye ihtiyaç duyar.
  @AnyShopMember()
  @Get()
  async findAll(@CurrentShop() shop: ShopAccessInfo) {
    return (await this.bankAccountsService.findAll()).map((a) => accountView(a, shop));
  }

  @AnyShopMember()
  @Get(':id')
  async findOne(@CurrentShop() shop: ShopAccessInfo, @Param('id', ParseUUIDPipe) id: string) {
    return accountView(await this.bankAccountsService.findOne(id), shop);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBankAccountDto,
  ) {
    return this.bankAccountsService.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.bankAccountsService.remove(id);
  }
}
