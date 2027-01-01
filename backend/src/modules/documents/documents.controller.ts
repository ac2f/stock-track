import {
  Controller,
  Get,
  HttpException,
  InternalServerErrorException,
  Logger,
  Param,
  ParseUUIDPipe,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { QueryStatementDto } from '../customers/dto/query-statement.dto';
import { QueryExpenseDto } from '../expenses/dto/expense.dto';
import { ExportService } from './services/export.service';
import { QuoteDocumentService } from './services/quote-document.service';
import { DocumentHtmlService } from './services/document-html.service';
import {
  DocumentPdfService,
  describePdfError,
} from './services/document-pdf.service';
import { DocModel } from './services/document-model';
import { filterTo } from '../../common/utils/tr-day.util';
import { ComparisonQueryDto } from '../reports/dto/report-query.dto';
import { ComparisonService } from '../reports/services/comparison.service';
import { reportPeriod } from '../reports/report-period';
import { isDatabaseDown } from '../../common/filters/all-exceptions.filter';
import { ShopAccess } from '../../common/shop/shop-access.decorator';

const HTML = 'text/html; charset=utf-8';
const CSV = 'text/csv; charset=utf-8';
const PDF = 'application/pdf';
const XLSX =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Belge üretimi. Yazdırılabilir belgeler (fatura/fiş/ekstre/rapor) TEK TİP,
 * düzenlenebilir HTML olarak döner; tarayıcıda açılıp Ctrl+P ile PDF alınır.
 * Veri dökümleri ayrıca CSV/Excel olarak indirilebilir.
 */
@ApiTags('documents')
@ApiBearerAuth()
@Controller({ version: '1' })
export class DocumentsController {
  private readonly logger = new Logger(DocumentsController.name);

  constructor(
    private readonly exports: ExportService,
    private readonly quoteDocs: QuoteDocumentService,
    private readonly html: DocumentHtmlService,
    private readonly pdf: DocumentPdfService,
    private readonly comparison: ComparisonService,
  ) {}

  // ── Yazdırılabilir HTML belgeler (belgenin ait olduğu alanın okuması) ──

  @ShopAccess('sales', 'read')
  @Get('sales/:id/print')
  async saleInvoice(
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    res.set({ 'Content-Type': HTML });
    return this.html.saleHtml(id);
  }

  @ShopAccess('processing', 'read')
  @Get('processing/:id/print')
  async processingReceipt(
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    res.set({ 'Content-Type': HTML });
    return this.html.processingHtml(id);
  }

  // Düzenlenebilir HTML şablondan yazdırılabilir teklif (Ctrl+P ile PDF).
  @ShopAccess('quotes', 'read')
  @Get('quotes/:id/print')
  async quotePrint(
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    res.set({ 'Content-Type': HTML });
    return this.quoteDocs.quoteHtml(id);
  }

  // Teklif kalemlerinin CSV (tablo) çıktısı — Excel'de açılır.
  @ShopAccess('quotes', 'read')
  @Get('quotes/:id/csv')
  async quoteCsv(
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const csv = await this.quoteDocs.quoteCsv(id);
    return this.stream(
      res,
      Buffer.from(csv, 'utf-8'),
      CSV,
      `teklif-${id.slice(0, 8)}.csv`,
    );
  }

  // Cari ekstre, yazdırılabilir HTML. (`customers/:id/statement` müşteri
  // modülünün JSON ekstresidir; bu yüzden HTML ayrı yolda.)
  // Dönem: varsayılan son borç kapatmadan bugüne; ?scope=all veya ?from=&to=.
  @ShopAccess('payments', 'read')
  @Get('customers/:id/statement/print')
  async statement(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: QueryStatementDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    res.set({ 'Content-Type': HTML });
    return this.html.customerStatementHtml(id, query);
  }

  // Cari ekstre PDF olarak (A4, gömülü Türkçe yazı tipi). Tarayıcıda açılır,
  // oradan indirilir/yazdırılır; dönem yukarıdaki gibi. `?download=1` indirir.
  @ShopAccess('payments', 'read')
  @Get('customers/:id/statement.pdf')
  async statementPdf(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: QueryStatementDto,
    @Query('download') download: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const doc = await this.stage<DocModel>('Ekstre hazırlanamadı', () =>
      this.html.customerStatementDoc(id, query),
    );
    const buf = await this.stage('PDF oluşturulamadı', () => this.pdf.render(doc));
    const name = fileSlug(doc.parties[0]?.lines[0] ?? id.slice(0, 8));
    return this.stream(
      res,
      buf,
      PDF,
      `ekstre-${name}.pdf`,
      download === '1' || download === 'true' ? 'attachment' : 'inline',
    );
  }

  // Cari ekstrenin CSV (tablo) çıktısı — Excel'de açılır. Dönem yukarıdaki gibi.
  @ShopAccess('payments', 'read')
  @Get('customers/:id/statement.csv')
  async statementCsv(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: QueryStatementDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const csv = await this.exports.customerLedgerCsv(id, query);
    return this.stream(
      res,
      Buffer.from(csv, 'utf-8'),
      CSV,
      `ekstre-${id.slice(0, 8)}.csv`,
    );
  }

  // Müşterinin sizdeki malzemesinin dökümü: HTML ve PDF (tutar yok, stok okuma izni).
  @ShopAccess('stock', 'read')
  @Get('customers/:id/materials/print')
  async ownerMaterials(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response): Promise<string> {
    res.set({ 'Content-Type': HTML });
    return this.html.ownerMaterialsHtml(id);
  }

  @ShopAccess('stock', 'read')
  @Get('customers/:id/materials.pdf')
  async ownerMaterialsPdf(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const doc = await this.stage<DocModel>('Döküm hazırlanamadı', () => this.html.ownerMaterialsDoc(id));
    const buf = await this.stage('PDF oluşturulamadı', () => this.pdf.render(doc));
    return this.stream(res, buf, PDF, `malzeme-${fileSlug(doc.parties[0]?.lines[0] ?? '')}.pdf`, 'inline');
  }

  // Gider raporu (yazdırılabilir HTML).
  @ShopAccess('expenses', 'read')
  @Get('expenses/report/print')
  async expensesReport(
    @Query() query: QueryExpenseDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    res.set({ 'Content-Type': HTML });
    return this.html.expensesReportHtml(query);
  }

  // Mali rapor: kâr/zarar + yaşlandırma (yazdırılabilir HTML).
  @ShopAccess('reports', 'read')
  @Get('reports/financial/print')
  async financialReport(
    @Res({ passthrough: true }) res: Response,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('currency') currency?: string,
  ): Promise<string> {
    res.set({ 'Content-Type': HTML });
    return this.html.financialReportHtml(from, to, currency);
  }

  @ShopAccess('reports', 'read')
  @Get('reports/comparison/print')
  async comparisonPrint(@Query() q: ComparisonQueryDto, @Res({ passthrough: true }) res: Response): Promise<string> {
    res.set({ 'Content-Type': HTML });
    return this.html.comparisonHtml(await this.comparison.compare(q.period ?? 'month', q, await this.html.reportUnit(q.currency)));
  }

  @ShopAccess('reports', 'read')
  @Get('reports/comparison.xlsx')
  async comparisonXlsx(@Query() q: ComparisonQueryDto, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const report = await this.comparison.compare(q.period ?? 'month', q, await this.html.reportUnit(q.currency));
    return this.stream(res, await this.exports.comparisonXlsx(report), XLSX, `karsilastirma-${report.current.from}.xlsx`);
  }

  // ── Excel dışa aktarım ──────────────────────────────────────────────

  @ShopAccess('reports', 'read')
  @Get('reports/aging.xlsx')
  async agingXlsx(
    @Res({ passthrough: true }) res: Response,
    @Query('customerId') customerId?: string,
    @Query('asOf') asOf?: string,
    @Query('currency') currency?: string,
  ): Promise<StreamableFile> {
    const buf = await this.exports.agingXlsx(
      customerId,
      asOf ? filterTo(asOf) : undefined,
      await this.html.reportUnit(currency),
    );
    return this.stream(res, buf, XLSX, 'yaslandirma.xlsx');
  }

  @ShopAccess('reports', 'read')
  @Get('reports/profit-loss.xlsx')
  async profitLossXlsx(
    @Res({ passthrough: true }) res: Response,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('currency') currency?: string,
  ): Promise<StreamableFile> {
    // `to` günü dahil (Türkiye saati); profitLoss bitişi hariç tutar.
    const period = reportPeriod(from, to);
    const buf = await this.exports.profitLossXlsx(from ? period.start : undefined, period.end, await this.html.reportUnit(currency));
    return this.stream(res, buf, XLSX, 'kar-zarar.xlsx');
  }

  @ShopAccess('reports', 'read')
  @Get('reports/stock-value.xlsx')
  async stockValueXlsx(
    @Res({ passthrough: true }) res: Response,
    @Query('warehouseId') warehouseId?: string,
  ): Promise<StreamableFile> {
    const buf = await this.exports.stockValueXlsx(warehouseId);
    return this.stream(res, buf, XLSX, 'stok-degeri.xlsx');
  }

  @ShopAccess('payments', 'read')
  @Get('customers/:id/ledger.xlsx')
  async ledgerXlsx(
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const buf = await this.exports.customerLedgerXlsx(id);
    return this.stream(res, buf, XLSX, `cari-ekstre-${id.slice(0, 8)}.xlsx`);
  }

  /**
   * Beklenmeyen bir hatayı genel "Beklenmeyen bir hata oluştu" yerine kısa,
   * gerçek nedenle bildirir (tam yığın günlüğe yazılır). Bilinen HTTP hataları
   * ve veritabanı kesintisi olduğu gibi geçer: bunları filtre zaten doğru
   * durum koduyla yanıtlar.
   */
  private async stage<T>(what: string, fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof HttpException || isDatabaseDown(e)) throw e;
      this.logger.error(`${what}: ${describePdfError(e)}`, (e as Error)?.stack);
      throw new InternalServerErrorException(`${what}: ${describePdfError(e)}`);
    }
  }

  private stream(
    res: Response,
    buf: Buffer,
    contentType: string,
    filename: string,
    disposition: 'inline' | 'attachment' = 'attachment',
  ): StreamableFile {
    res.set({
      'Content-Type': contentType,
      'Content-Disposition': `${disposition}; filename="${filename}"`,
    });
    return new StreamableFile(buf);
  }
}

/** Dosya adı için: küçük harf, Türkçe karakterler sadeleşir, ASCII ve tire. */
function fileSlug(name: string): string {
  const map: Record<string, string> = {
    ç: 'c', ğ: 'g', ı: 'i', i̇: 'i', ö: 'o', ş: 's', ü: 'u',
  };
  const out = name
    .toLocaleLowerCase('tr-TR')
    .replace(/[çğıöşü]|i̇/g, (c) => map[c] ?? c)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return out || 'cari';
}
