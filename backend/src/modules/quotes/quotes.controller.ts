import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CreateQuoteDto } from './dto/create-quote.dto';
import { QuoteMachineDto } from './dto/quote-machine.dto';
import { ConvertQuoteDto } from './dto/convert-quote.dto';
import { QueryQuoteDto } from './dto/query-quote.dto';
import { UpdateQuoteStatusDto } from './dto/update-quote-status.dto';
import { QuotesService } from './services/quotes.service';
import { QuoteRepriceService } from './services/quote-reprice.service';
import { RepriceQuoteDto } from './dto/reprice-quote.dto';
import { MachineLoadService } from '../processing/services/machine-load.service';
import { SuggestedDayQueryDto } from './dto/suggested-day.dto';
import { QuoteShareService } from './services/quote-share.service';
import { QuoteStatsQueryDto, RejectRevisionDto, SaveQuoteTemplateDto } from './dto/quote-share.dto';
import { SettingsService } from '../settings/settings.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { ForbiddenException } from '@nestjs/common';
import { CurrentShop } from '../../common/decorators/current-shop.decorator';
import type { ShopAccessInfo } from '../shops/shop-access.service';
import { ShopFeatureRequired, ShopScope } from '../../common/shop/shop-access.decorator';

@ApiTags('quotes')
@ApiBearerAuth()
@ShopScope('quotes')
@Controller({ path: 'quotes', version: '1' })
export class QuotesController {
  constructor(
    private readonly quotesService: QuotesService,
    private readonly reprice: QuoteRepriceService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly shareService: QuoteShareService,
    private readonly machineLoad: MachineLoadService,
  ) {}

  /** Dönüşüm oranı, kazanılan/kaybedilen tutar ve kayıp nedenleri. */
  @Get('stats')
  stats(@Query() q: QuoteStatsQueryDto) {
    return this.shareService.stats(q.from, q.to);
  }

  // ── Hazır teklif şablonları ──
  @Get('templates')
  templates() {
    return this.shareService.listTemplates();
  }

  @Post('templates')
  saveTemplate(@Body() dto: SaveQuoteTemplateDto) {
    return this.shareService.saveTemplate(dto);
  }

  @Patch('templates/:tid')
  updateTemplate(@Param('tid', ParseUUIDPipe) tid: string, @Body() dto: SaveQuoteTemplateDto) {
    return this.shareService.saveTemplate(dto, tid);
  }

  @Post('templates/:tid/use')
  useTemplate(@Param('tid', ParseUUIDPipe) tid: string) {
    return this.shareService.useTemplate(tid);
  }

  @Delete('templates/:tid')
  @HttpCode(204)
  async deleteTemplate(@Param('tid', ParseUUIDPipe) tid: string): Promise<void> {
    await this.shareService.deleteTemplate(tid);
  }

  /** Teklifi bağlantıyla paylaş (taslaksa "gönderildi" olur); jeton döner. */
  @Post(':id/share')
  share(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('id') userId: string) {
    return this.shareService.share(id, userId);
  }

  @Delete(':id/share')
  @HttpCode(204)
  async unshare(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.shareService.unshare(id);
  }

  /** Müşteri hatırlatıldı (WhatsApp/telefon) — hatırlatma zamanını kaydeder. */
  @Post(':id/remind')
  remind(@Param('id', ParseUUIDPipe) id: string) {
    return this.shareService.markReminded(id);
  }

  /** Teklifteki makinelerin önündeki işe bakarak önerilen teslim günü (yalnız öneri). */
  @Get('suggested-day')
  suggestedDay(@Query() q: SuggestedDayQueryDto) {
    return this.machineLoad.suggest(
      q.work.split(',').map((w) => {
        const [machineId, minutes] = w.split(':');
        return { machineId, minutes: Number(minutes) };
      }),
    );
  }

  /** Onaylı teklif fiyat düzeltme penceresi: açık mı, ne zamana kadar (her üye okur). */
  @Get('price-edit')
  priceEditWindow() {
    return this.settings.getPriceEditWindow();
  }

  /** Pencereyi 10 dakikalığına açar / kapatır — yalnız işletme sahibi ve yönetici. */
  @Post('price-edit/:action')
  async setPriceEditWindow(
    @Param('action') action: string,
    @CurrentShop() shop: ShopAccessInfo,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (!shop.isOwner && !shop.isAdmin) {
      throw new ForbiddenException('Fiyat düzeltmeyi yalnız işletme sahibi veya yönetici açabilir.');
    }
    if (action !== 'open' && action !== 'close') throw new ForbiddenException('Geçersiz işlem.');
    const open = action === 'open';
    const res = await this.settings.setPriceEditWindow(open, user?.fullName);
    void this.audit.record({
      action: open ? 'price-edit.open' : 'price-edit.close',
      entity: 'settings',
      summary: open
        ? `Onaylı teklif fiyat düzeltme ${res.minutes} dakikalığına açıldı`
        : 'Onaylı teklif fiyat düzeltme kapatıldı',
    });
    return res;
  }

  /** Onaylı teklifte fiyat düzeltme önizlemesi (kaydetmez). */
  @Post(':id/reprice/preview')
  repricePreview(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RepriceQuoteDto) {
    return this.reprice.preview(id, dto.items, dto.totalPrice);
  }

  /** Onaylı teklifte fiyat düzeltme: teklif + satış + kuyruk işleri + cari. */
  @Post(':id/reprice')
  repriceApply(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RepriceQuoteDto, @CurrentUser('id') userId: string) {
    return this.reprice.apply(id, dto.items, userId, dto.totalPrice);
  }
  @Post()
  create(@Body() dto: CreateQuoteDto, @CurrentUser('id') userId: string) {
    return this.quotesService.create(dto, userId);
  }

  @Get()
  findAll(@Query() query: QueryQuoteDto) {
    return this.quotesService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.quotesService.findOne(id);
  }

  /** Müşteriye gönderilmiş eski hâller ve müşterinin yanıtları (yalnız işletme görür). */
  @Get(':id/versions')
  versions(@Param('id', ParseUUIDPipe) id: string) {
    return this.quotesService.versions(id);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateQuoteDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.quotesService.update(id, dto, userId);
  }

  /** Teklifi makineye bağlar (yalnız rapor/kuyruk; onaylı ve dönüşmüş teklifte de çalışır). */
  @Patch(':id/machine')
  setMachine(@Param('id', ParseUUIDPipe) id: string, @Body() dto: QuoteMachineDto) {
    return this.quotesService.setMachine(id, dto);
  }

  /** Müşterinin değişiklik isteğini nedeniyle reddeder; teklif bu haliyle geçerli kalır. */
  @Post(':id/revision/reject')
  rejectRevision(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RejectRevisionDto) {
    return this.quotesService.rejectRevision(id, dto.note);
  }

  @Patch(':id/status')
  setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateQuoteStatusDto,
  ) {
    return this.quotesService.setStatus(id, dto.status, { lostReason: dto.lostReason, lostNote: dto.lostNote }, undefined, dto.seenItemId);
  }

  // ACCEPTED teklifi satış + işleme kayıtlarına dönüştürür (satışı yapan token'dan).
  @Post(':id/convert')
  convert(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Body() dto: ConvertQuoteDto,
    @CurrentShop() shop: ShopAccessInfo,
  ) {
    return this.quotesService.convert(id, userId, {
      completeProcessing: dto.completeProcessing ?? false,
      seenItemId: dto.seenItemId,
      credit: { canOverride: shop.isOwner || shop.isAdmin, override: dto.creditOverride },
    });
  }

  /**
   * İşe dönüşmüş teklifin klasörlerini dükkân bilgisayarından yeniden ister
   * (runner kapalıyken dönüştüyse ya da klasör silindiyse).
   */
  @ShopFeatureRequired('corel')
  @Post(':id/request-folders')
  requestFolders(@Param('id', ParseUUIDPipe) id: string) {
    return this.quotesService.requestFolders(id);
  }

  // Teklifi sil: kuyruk işlerini + (varsa) dönüşen satışı geri alır, ekstreden düşer.
  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.quotesService.remove(id);
  }
}
