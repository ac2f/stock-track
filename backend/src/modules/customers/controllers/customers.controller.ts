import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  ForbiddenException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { ShopAccessInfo } from '../../shops/shop-access.service';
import { AuditService } from '../../audit/audit.service';
import { ShopContext } from '../../../common/shop/shop-context';
import { CustomerDataExportService } from '../services/customer-data-export.service';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { CreateCustomerDto } from '../dto/create-customer.dto';
import { UpdateCustomerDto } from '../dto/update-customer.dto';
import { QueryCustomerDto } from '../dto/query-customer.dto';
import { CurrentShop } from '../../../common/decorators/current-shop.decorator';
import { undoRole } from '../services/payments.service';
import { SetCustomerActiveDto } from '../dto/set-customer-active.dto';
import { CreateLedgerEntryDto } from '../dto/create-ledger-entry.dto';
import { ApplyDiscountDto, SettleDebtDto } from '../dto/apply-discount.dto';
import { QueryStatementDto } from '../dto/query-statement.dto';
import { CustomersService } from '../services/customers.service';
import { ShopAccess, ShopScope } from '../../../common/shop/shop-access.decorator';
import { SettingsService } from '../../settings/settings.service';

@ApiTags('customers')
@ApiBearerAuth()
@ShopScope('customers')
@Controller({ path: 'customers', version: '1' })
export class CustomersController {
  constructor(
    private readonly customersService: CustomersService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly dataExport: CustomerDataExportService,
  ) {}

  // Çalışan yeni müşteri açabilir (ör. tahsilat öncesi cari oluşturma).
  @Post()
  create(@Body() dto: CreateCustomerDto) {
    return this.customersService.create(dto);
  }

  @Get()
  findAll(@Query() query: QueryCustomerDto) {
    return this.customersService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.customersService.findOne(id);
  }

  @Patch(':id/active')
  setActive(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetCustomerActiveDto) {
    return this.customersService.setActive(id, dto.isActive);
  }

  // Cari hareket dökümü (tüm geçmiş).
  @ShopAccess('payments', 'read')
  @Get(':id/ledger')
  ledger(@Param('id', ParseUUIDPipe) id: string) {
    return this.customersService.getLedger(id);
  }

  /**
   * Dönemlenmiş cari ekstre. Varsayılan: borcun en son kapandığı andan bugüne.
   * `?scope=all` tüm geçmişi, `?from=&to=` serbest aralığı verir (borç
   * kapanmadan öncesi de görülebilir). Dönem başı bakiyesi devir olarak döner.
   */
  @ShopAccess('payments', 'read')
  @Get(':id/statement')
  statement(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: QueryStatementDto,
  ) {
    return this.settings
      .getDisplay()
      .then((d) => this.customersService.getStatement(id, { ...query, detail: query.detail ?? d.statementDetail }));
  }

  // #8b Cariye elle (geçmiş tarihli) borç/alacak hareketi ekle (yalnızca Sahip).
  @ShopAccess('payments', 'write')
  @Post(':id/ledger-entry')
  addLedgerEntry(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateLedgerEntryDto,
  ) {
    return this.customersService.addLedgerEntry(id, dto);
  }

  // Yanlış girilen cari hareketini geri al (ödeme/indirim/manuel).
  // Çalışan yalnızca son günlerdekini, işletme yöneticisi her zaman geri alabilir.
  @ShopAccess('payments', 'write')
  @Delete(':id/ledger/:entryId')
  removeLedgerEntry(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('entryId', ParseUUIDPipe) entryId: string,
    @CurrentShop() shop: ShopAccessInfo,
  ) {
    return this.customersService.removeLedgerEntry(id, entryId, undoRole(shop));
  }

  // #5 İndirim (borç kapatma/yuvarlama) — ekstrede "İndirim" olarak görünür.
  @ShopAccess('payments', 'write')
  @Post(':id/discount')
  applyDiscount(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApplyDiscountDto,
  ) {
    return this.customersService.applyDiscount(id, dto);
  }

  // #5 Borcu kapat: tahsil edilen tutar + kalan fark indirim (tek transaction).
  @ShopAccess('payments', 'write')
  @Post(':id/settle')
  settleDebt(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SettleDebtDto,
  ) {
    return this.customersService.settleDebt(id, dto);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCustomerDto,
  ) {
    return this.customersService.update(id, dto);
  }

  // Mali kaydı olan müşteri silinmez, anonimleştirilir; hareketsiz müşteri silinir (bkz. CustomersService.remove).
  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    const res = await this.customersService.remove(id);
    // Önce eski izin kişisel içeriği karartılır, sonra bu işlemin kaydı yazılır (kendi kaydı karartılmasın).
    await this.audit.redactEntity('customers', id, ShopContext.shopId() ?? null);
    await this.audit.record({
      action: res.mode === 'deleted' ? 'delete' : 'anonymize',
      entity: 'customers',
      entityId: id,
      summary: res.mode === 'deleted' ? 'Müşteri silindi (hareketsiz)' : 'Müşteri anonimleştirildi (mali kayıtlar korundu)',
    });
    return res;
  }

  // KVKK: silme/unutulma talebi. Hareketi olsa da kişisel bilgiler silinir; yalnız işletme yöneticisi.
  @Post(':id/anonymize')
  async anonymize(@Req() req: Request & { shopAccess?: ShopAccessInfo }, @Param('id', ParseUUIDPipe) id: string) {
    this.assertAdmin(req);
    const customer = await this.customersService.anonymize(id);
    await this.audit.redactEntity('customers', id, ShopContext.shopId() ?? null);
    await this.audit.record({ action: 'anonymize', entity: 'customers', entityId: id, summary: 'KVKK talebiyle anonimleştirildi' });
    return customer;
  }

  // KVKK: erişim hakkı — müşterinin işletmedeki tüm verisi (JSON).
  @ShopAccess('customers', 'read')
  @Get(':id/kvkk-export')
  async kvkkExport(@Req() req: Request & { shopAccess?: ShopAccessInfo }, @Param('id', ParseUUIDPipe) id: string) {
    this.assertAdmin(req);
    const data = await this.dataExport.export(id);
    await this.audit.record({ action: 'export', entity: 'customers', entityId: id, summary: 'Müşteri verisi dışa aktarıldı (KVKK)' });
    return data;
  }

  private assertAdmin(req: { shopAccess?: ShopAccessInfo }): void {
    const a = req.shopAccess;
    if (!a || !(a.isOwner || a.isAdmin)) {
      throw new ForbiddenException('Bu işlemi yalnız işletme yöneticisi yapabilir.');
    }
  }

  // Müşteri portalı için salt-okunur paylaşılabilir bağlantı üretir/yeniler.
  @Post(':id/portal-token')
  async issuePortalToken(@Param('id', ParseUUIDPipe) id: string) {
    const token = await this.customersService.issuePortalToken(id);
    // Temel adres sistem sahibinin ayarıdır (işletme değiştiremez): bağlantı hep güvenilir adrese gider.
    const { portalBaseUrl } = await this.settings.getBusiness();
    return { token, url: `${portalBaseUrl.replace(/\/+$/, '')}/${token}` };
  }

  // Portal erişimini iptal eder.
  @Delete(':id/portal-token')
  revokePortalToken(@Param('id', ParseUUIDPipe) id: string) {
    return this.customersService.revokePortalToken(id);
  }
}
