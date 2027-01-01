import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentShop } from '../../common/decorators/current-shop.decorator';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { assertValidLogoPng, LOGO_MAX_BYTES } from '../../common/logo.util';
import { ChangeRequestsService } from '../change-requests/change-requests.service';
import { BusinessApprovalService } from './business-approval.service';
import { can, requireAccess } from '../field/field-access';
import type { ShopAccessInfo } from '../shops/shop-access.service';
import {
  businessView,
  COREL_ONLY_CUT_FIELDS,
  cutPricingView,
  SettingsService,
} from './settings.service';
import { UpdateBusinessDto } from './dto/update-business.dto';
import { UpdateTelegramDto } from './dto/update-telegram.dto';
import { UpdatePricingDto } from './dto/update-pricing.dto';
import { UpdateDisplayDto } from './dto/update-display.dto';
import { DayRatesDto, UpdateCurrencyDto } from './dto/update-currency.dto';
import { CurrencyService } from '../currency/currency.service';
import { UpdateFinanceDto } from './dto/update-finance.dto';
import { UpdateCutPricingDto } from './dto/update-cut-pricing.dto';
import { UpdateCustomerPricingDto } from './dto/update-customer-pricing.dto';
import { UpdateMorningSummaryDto } from './dto/update-morning-summary.dto';
import { UpdateFolderSettingsDto } from './dto/update-folder-settings.dto';
import {
  AnyShopMember,
  ShopAccess,
  ShopFeatureRequired,
  ShopScope,
} from '../../common/shop/shop-access.decorator';
import { LEDGER_CURRENCY } from '../../common/money/currency';
import { PrimaryOnly } from '../sync/sync.decorators';
import { Cached } from '../../common/cache/cached.decorator';
import { CacheGroup } from '../../common/cache/cache.groups';

const actorOf = (u: AuthenticatedUser) => ({ id: u.id, name: u.fullName ?? '' });

/**
 * Dükkân ayarları. İşletme/proje kimliği (ad, adres, telefon, VKN), fiyatlar,
 * bildirim sohbeti ... her dükkânın kendisinindir. Arayüzün ve formların
 * ihtiyaç duyduğu okumalar dükkânın her üyesine açıktır; gerisi "Dükkân
 * ayarları" iznine bağlıdır.
 *
 * Sistem ve platform ayarları İŞLETMEYE GÖNDERİLMEZ (alan bile yoktur):
 *  - Telegram bot jetonu, yedek sohbeti, yetkili kullanıcılar → yalnız sistem sahibi.
 *  - Portal temel adresi, logo yolu → yalnız sistem sahibi görür ve değiştirir.
 *  - Corel / runner / klasör oluşturucu → yalnız sistem sahibinin açtığı işletmeler.
 */
@ApiTags('settings')
@ApiBearerAuth()
@ShopScope('settings')
@Controller({ path: 'settings', version: '1' })
export class SettingsController {
  constructor(
    private readonly settings: SettingsService,
    private readonly approvals: BusinessApprovalService,
    private readonly requests: ChangeRequestsService,
    private readonly currency: CurrencyService,
  ) {}

  // Yanıt, oturumdaki kullanıcının rolüne göre değişir (portal adresi yalnız sistem sahibine)
  // → önbellek kullanıcı başınadır.
  @Cached({ group: CacheGroup.SETTINGS, ttl: 300, perUser: true })
  @AnyShopMember()
  @Get('business')
  async getBusiness(@CurrentShop() shop: ShopAccessInfo) {
    return businessView(await this.settings.getBusiness(), shop.isOwner);
  }

  /**
   * Belgelerde görünen işletme bilgisi (ad, adres, telefon, vergi no): sistem sahibi dışında
   * ONAYA gider, onaylanana dek eski bilgi geçerlidir (yanıtta `pendingChange`). Portal adresi ve
   * logo yolu eskisi gibi yalnız sistem sahibinindir.
   */
  @Put('business')
  async updateBusiness(
    @Body() dto: UpdateBusinessDto,
    @CurrentShop() shop: ShopAccessInfo,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (shop.isOwner) return this.settings.update(dto, true);
    const { rest } = await this.approvals.submitDocumentInfo(shop.shopId, dto, actorOf(user));
    const view = await this.settings.update(rest, false);
    return { ...view, pendingChange: await this.pendingInfo(shop.shopId) };
  }

  /** Bekleyen işletme bilgisi/logo talepleri (arayüzdeki "Onay bekleyen değişiklik var" bandı). */
  @AnyShopMember()
  @Get('business/pending')
  async pendingBusiness(@CurrentShop() shop: ShopAccessInfo) {
    const all = await this.requests.pendingForShop(shop.shopId);
    return {
      info: all.find((r) => r.type === 'business_info') ?? null,
      logo: all.find((r) => r.type === 'business_logo') ?? null,
    };
  }

  /** Onaylı logo (data: URL) ya da null. */
  @AnyShopMember()
  @Get('logo')
  async getLogo() {
    const png = await this.settings.getLogo();
    return { dataUrl: png ? `data:image/png;base64,${png.toString('base64')}` : null };
  }

  /**
   * Logo değişikliği talebi (sistem sahibi hemen uygular). Dosya istemcide 512×512 şeffaf PNG'ye
   * çevrilir; sunucu yine de katı doğrular (imza, IHDR, boyut, ≤2 MB). Onaylanana dek eski logo
   * geçerlidir; bekleyen logo sahibe önizlenir (change-requests/:id/attachment).
   */
  @PrimaryOnly()
  @Post('logo')
  @HttpCode(202)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: LOGO_MAX_BYTES + 1, files: 1 } }))
  async uploadLogo(
    @UploadedFile() file: { buffer: Buffer } | undefined,
    @CurrentShop() shop: ShopAccessInfo,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (!file) throw new BadRequestException('Logo dosyası (file) gerekli.');
    if (shop.isOwner) {
      await this.settings.setLogo(assertValidLogoPng(file.buffer));
      return { applied: true, request: null };
    }
    return { applied: false, request: await this.approvals.submitLogo(shop.shopId, file.buffer, actorOf(user)) };
  }

  @PrimaryOnly()
  @Delete('logo')
  @HttpCode(202)
  async removeLogo(@CurrentShop() shop: ShopAccessInfo, @CurrentUser() user: AuthenticatedUser) {
    if (shop.isOwner) {
      await this.settings.setLogo(null);
      return { applied: true, request: null };
    }
    return { applied: false, request: await this.approvals.submitLogoRemoval(shop.shopId, actorOf(user)) };
  }

  private async pendingInfo(shopId: string) {
    return (await this.requests.pendingForShop(shopId)).find((r) => r.type === 'business_info') ?? null;
  }

  /** Ana para birimi, kullanılan birimler, güncel kurlar (işletmenin kendi kuru varsa o). Bütün formlar okur. */
  @AnyShopMember()
  @Get('currency')
  async getCurrency() {
    return { ...(await this.currency.shopPrefs()), base: LEDGER_CURRENCY, rates: await this.currency.rateList() };
  }

  /** Bir günün kurları (geçmiş tarihli tahsilat için): {"TRY": 1, "USD": 42}. */
  @AnyShopMember()
  @Get('currency/rates')
  dayRates(@Query() q: DayRatesDto) {
    return this.currency.rates(new Date(q.date));
  }

  /** Kayıtlı tutarlar değişmez: yalnız görüntüleme, yeni kayıtların birimi ve işletmenin kendi kuru. */
  @Put('currency')
  async updateCurrency(@Body() dto: UpdateCurrencyDto) {
    for (const r of dto.rates ?? []) await this.currency.setShopRate(r.currency, r.rate);
    // Kuru olmayan birim ana birim olamaz.
    if (dto.main) await this.currency.reportUnit(dto.main);
    await this.settings.updateCurrency(dto);
    return this.getCurrency();
  }

  /**
   * Görünüm tercihleri. Okuma tüm oturum açmışlarda — arayüz düğmeleri
   * buna göre çizilir.
   */
  @AnyShopMember()
  @Get('display')
  getDisplay() {
    return this.settings.getDisplay();
  }

  @Put('display')
  updateDisplay(@Body() dto: UpdateDisplayDto) {
    return this.settings.updateDisplay(dto);
  }

  /** Mali belge ayarları: KDV açık/kapalı, varsayılan oran ve fiyat biçimi, varsayılan vade. */
  @AnyShopMember()
  @Get('finance')
  getFinance() {
    return this.settings.getFinance();
  }

  @Put('finance')
  updateFinance(@Body() dto: UpdateFinanceDto) {
    return this.settings.updateFinance(dto);
  }

  /** Satış kâr yüzdesi ve konsinye komisyon oranı. */
  @AnyShopMember()
  @Get('pricing')
  getPricing(@CurrentShop() shop: ShopAccessInfo) {
    // Kâr oranını Fiyat Çatıları (katalog) ve Ayarlar kullanır; teklif/satış formu hazır fiyatı ayrı uçtan alır.
    if (!can(shop, 'catalog', 'read')) requireAccess(shop, 'settings', 'read');
    return this.settings.getPricing();
  }

  @Put('pricing')
  updatePricing(@Body() dto: UpdatePricingDto) {
    return this.settings.updatePricing(dto);
  }

  /**
   * İşleme / hizmet fiyatlandırması — tek menü: m², metre, süre (saatlik ücret
   * ve asgari süre), adet. Okuma her üyeye (teklif ekranı varsayılan fiyatı
   * buradan alır). Makine hızları ve asgari alan yalnız Corel özelliği açık
   * işletmeye döner.
   */
  /** Müşteri grupları liste indirimleri ve sadakat kademeleri (teklif formu okur). */
  @AnyShopMember()
  @Get('customer-pricing')
  getCustomerPricing() {
    return this.settings.getCustomerPricing();
  }

  @Put('customer-pricing')
  updateCustomerPricing(@Body() dto: UpdateCustomerPricingDto) {
    return this.settings.updateCustomerPricing(dto);
  }

  @AnyShopMember()
  @Get('cut-pricing')
  async getCutPricing(@CurrentShop() shop: ShopAccessInfo) {
    return cutPricingView(await this.settings.getCutPricing(), shop.features);
  }

  @Put('cut-pricing')
  async updateCutPricing(@Body() dto: UpdateCutPricingDto, @CurrentShop() shop: ShopAccessInfo) {
    const patch: UpdateCutPricingDto = { ...dto };
    // Corel özelliği kapalı işletme Corel'e özgü alanları yazamaz (arayüz zaten göstermez).
    if (!shop.features.corel) for (const f of COREL_ONLY_CUT_FIELDS) delete patch[f];
    await this.settings.updateCutPricing(patch);
    return cutPricingView(await this.settings.getCutPricing(), shop.features);
  }

  /** Sabah özeti (Telegram): açık/kapalı ve gönderim zamanı. */
  @Get('morning-summary')
  getMorningSummary() {
    return this.settings.getMorningSummary();
  }

  @Put('morning-summary')
  updateMorningSummary(@Body() dto: UpdateMorningSummaryDto) {
    return this.settings.updateMorningSummary(dto.enabled);
  }

  /**
   * CorelDRAW eklentisinin anahtarı. Eklentinin ayarına bir kez yapıştırılır;
   * bu dükkânın müşteri ve stok listesini okumasını sağlar. Anahtar bir tür
   * paroladır: yalnız ayarları değiştirebilenler görür. Özellik, sistem
   * sahibinin işletmeye açtığı bir hizmettir.
   */
  @ShopFeatureRequired('corel')
  @ShopAccess('settings', 'write')
  @Get('corel')
  getCorel() {
    return this.settings.getCorelStatus();
  }

  /** Yeni anahtar üretir; eski anahtarla gelen istekler reddedilir. */
  @ShopFeatureRequired('corel')
  @PrimaryOnly()
  @Post('corel/rotate')
  rotateCorel() {
    return this.settings.rotateCorelKey();
  }

  /** Anahtarı siler, entegrasyonu kapatır. */
  @ShopFeatureRequired('corel')
  @PrimaryOnly()
  @Delete('corel')
  disableCorel() {
    return this.settings.disableCorelKey();
  }

  /**
   * Dükkânın klasör oluşturucusu (runner): açık mı, belirteçteki işletme
   * kodu, malzeme satışına klasör, bu dükkânın gün klasörü kökü.
   */
  @ShopFeatureRequired('corel')
  @Get('folders')
  getFolders() {
    return this.settings.getFolderSettings();
  }

  @ShopFeatureRequired('corel')
  @Put('folders')
  updateFolders(@Body() dto: UpdateFolderSettingsDto) {
    return this.settings.updateFolderSettings(dto);
  }

  /**
   * Telegram durumu. İşletme yalnız kendi bildirim sohbetini, konu hedeflerini
   * ve botun kullanıcı adını görür; bot jetonu, yedek sohbeti, yetkili
   * kullanıcılar ve başka işletmelerin adları yalnız sistem sahibine döner.
   */
  @Get('telegram')
  getTelegram(@CurrentShop() shop: ShopAccessInfo) {
    return this.settings.getTelegramStatus(shop.isOwner, shop.features);
  }

  /**
   * Telegram ayarlarını arayüzden düzenler (anında geçerli). Bildirim sohbeti
   * ve konu hedefleri dükkânın; bot jetonu, yedek sohbeti ve yetkili
   * kullanıcılar sistemin (yalnız sistem sahibi). Tek bir sistem botu vardır:
   * işletme jeton girmez, botu kendi grubuna ekleyip grubun kimliğini yazar.
   */
  @PrimaryOnly()
  @Put('telegram')
  updateTelegram(@Body() dto: UpdateTelegramDto, @CurrentShop() shop: ShopAccessInfo) {
    return this.settings.updateTelegram(dto, shop.isOwner, shop.features);
  }
}
