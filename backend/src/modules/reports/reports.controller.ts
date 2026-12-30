import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import {
  AgingQueryDto,
  ComparisonQueryDto,
  ReportQueryDto,
  TopListQueryDto,
} from './dto/report-query.dto';
import { DashboardService } from './services/dashboard.service';
import { FinancialReportsService } from './services/financial-reports.service';
import { InventoryReportsService } from './services/inventory-reports.service';
import { filterTo } from '../../common/utils/tr-day.util';
import { reportPeriod } from './report-period';
import { todayIn } from '../processing/services/recurring-date.util';
import { ProfitAnalysisService } from './services/profit-analysis.service';
import { ComparisonService } from './services/comparison.service';
import { WasteReportService } from './services/waste-report.service';
import { ShopScope } from '../../common/shop/shop-access.decorator';
import { Cached } from '../../common/cache/cached.decorator';
import { CacheGroup } from '../../common/cache/cache.groups';

/** Mali raporlar — yalnızca İşletme Sahibi (OWNER). */
@ApiTags('reports')
@ApiBearerAuth()
@ShopScope('reports')
@Controller({ path: 'reports', version: '1' })
export class ReportsController {
  private readonly baseCurrency: string;

  constructor(
    private readonly dashboardService: DashboardService,
    private readonly financialReports: FinancialReportsService,
    private readonly inventoryReports: InventoryReportsService,
    private readonly profitAnalysis: ProfitAnalysisService,
    private readonly wasteReport: WasteReportService,
    private readonly comparison: ComparisonService,
    configService: ConfigService,
  ) {
    this.baseCurrency =
      configService.get<string>('currency.base') ??
      configService.get<string>('business.defaultCurrency') ??
      'TRY';
  }

  @Cached({ group: CacheGroup.SHOP, ttl: 30 })
  @Get('dashboard')
  dashboard(@Query() query: ReportQueryDto) {
    return this.dashboardService.summary(this.baseCurrency, query.from, query.to);
  }

  @Get('aging')
  aging(@Query() query: AgingQueryDto) {
    return this.financialReports.aging(
      query.customerId,
      query.asOf ? filterTo(query.asOf) : undefined,
    );
  }

  /**
   * Kâr analizi: satışların malzeme maliyeti düşülmüş brüt kârı + tamamlanan işler − giderler;
   * müşteriye ve ürün türüne göre. `from`/`to` (YYYY-MM-DD, ikisi de dahil); varsayılan bu ay.
   */
  @Get('profit-analysis')
  profitAnalysisReport(@Query() query: ReportQueryDto) {
    // Gün sınırları Türkiye saatine göre (gün başı 00:00 +03:00); `to` günü dahil.
    const { start } = reportPeriod(query.from, query.to);
    const end = reportPeriod(undefined, query.to ?? todayIn()).end!;
    return this.profitAnalysis.analyze(start, end);
  }

  /** Karşılaştırmalı rapor: hafta/ay/yıl ya da seçilen aralık, bir önceki dönemle; son 12 hafta/ay ve en çok değişenler. */
  @Get('comparison')
  comparisonReport(@Query() query: ComparisonQueryDto) {
    return this.comparison.compare(query.period ?? 'month', query);
  }

  /** Makine kazancı: dönemde cariye yansıyan iş ve satışlar bağlı oldukları makineye göre (varsayılan bu ay). */
  @Get('machine-earnings')
  machineEarnings(@Query() query: ReportQueryDto) {
    const { start } = reportPeriod(query.from, query.to);
    const end = reportPeriod(undefined, query.to ?? todayIn()).end!;
    return this.profitAnalysis.machineEarnings(start, end);
  }

  /** Fire: dönemde kendi tabakalarınızdan düşen, kullanılan ve boşa giden m² (varsayılan bu ay). Kâr hesabına karışmaz. */
  @Get('waste')
  waste(@Query() query: ReportQueryDto) {
    const { start } = reportPeriod(query.from, query.to);
    const end = reportPeriod(undefined, query.to ?? todayIn()).end!;
    return this.wasteReport.analyze(start, end);
  }

  @Get('profit-loss')
  profitLoss(@Query() query: ReportQueryDto) {
    // `to` günü dahil (Türkiye saati); servis bitişi hariç tutar.
    const p = reportPeriod(query.from, query.to);
    return this.financialReports.profitLoss(query.from ? p.start : undefined, p.end);
  }

  /** Teklifte yazandan fazlası borç yazılmış teklifler (yalnız liste). */
  @Get('over-billed-quotes')
  overBilledQuotes() {
    return this.financialReports.overBilledQuotes();
  }

  @Get('top-debtors')
  topDebtors(@Query() query: TopListQueryDto) {
    return this.financialReports.topDebtors(query.limit);
  }

  @Get('top-creditors')
  topCreditors(@Query() query: TopListQueryDto) {
    return this.financialReports.topCreditors(query.limit);
  }

  @Get('stock-value')
  stockValue(@Query() query: ReportQueryDto) {
    return this.inventoryReports.stockValue(query.warehouseId);
  }
}
