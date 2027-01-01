import { Balances, LEDGER_CURRENCY, currencyOf, sortCurrencies, totalRow } from '../../../common/money/currency';
import { toCsv } from '../../../common/utils/csv.util';
import { trDateText } from '../../../common/utils/tr-day.util';
import { SettingsService } from '../../settings/settings.service';
import { dailyTable, flattenStatement } from '../../customers/services/statement-view';
import { Injectable } from '@nestjs/common';
import { Workbook } from 'exceljs';
import type { ComparisonReport } from '../../reports/services/comparison.service';
import { FinancialReportsService } from '../../reports/services/financial-reports.service';
import { InventoryReportsService } from '../../reports/services/inventory-reports.service';
import { CustomersService } from '../../customers/services/customers.service';
import { PENDING_TITLE } from '../../customers/services/pending-jobs';
import { QueryStatementDto } from '../../customers/dto/query-statement.dto';
import { DOC_DISCLAIMER } from './document-model';
import { LedgerSourceType } from '../../../common/enums/ledger-source-type.enum';

/** Birim başına bir satır; bakiye yoksa tek sıfır satırı. */
const balanceRows = (b: Balances): [string, number][] =>
  Object.keys(b).length ? sortCurrencies(Object.keys(b)).map((c) => [c, b[c]]) : [[LEDGER_CURRENCY, 0]];

/** Cari hareket kaynağının Türkçe etiketleri (ekstre çıktılarında). */
const LEDGER_SOURCE_LABELS: Record<string, string> = {
  [LedgerSourceType.OPENING]: 'Açılış',
  [LedgerSourceType.PROCESSING]: 'İşleme',
  [LedgerSourceType.SALE]: 'Satış',
  [LedgerSourceType.QUOTE]: 'Teklif',
  [LedgerSourceType.PAYMENT]: 'Ödeme',
  [LedgerSourceType.DISCOUNT]: 'İndirim',
  [LedgerSourceType.MANUAL_ADJUSTMENT]: 'Manuel',
};

/**
 * Rapor ve cari dökümlerini gerçek .xlsx çalışma kitabına aktarır.
 * Rapor servisleri düz nesne döndürdüğü için ek serileştirme gerekmez.
 */
@Injectable()
export class ExportService {
  constructor(
    private readonly financialReports: FinancialReportsService,
    private readonly inventoryReports: InventoryReportsService,
    private readonly customersService: CustomersService,
    private readonly settings: SettingsService,
  ) {}

  private async statement(customerId: string, query: QueryStatementDto) {
    const detail = query.detail ?? (await this.settings.getDisplay()).statementDetail;
    return this.customersService.getStatement(customerId, { ...query, detail });
  }

  async agingXlsx(customerId?: string, asOf?: Date, currency = LEDGER_CURRENCY): Promise<Buffer> {
    const rows = await this.financialReports.aging(customerId, asOf, currency);
    const wb = new Workbook();
    const ws = wb.addWorksheet('Yaşlandırma');
    ws.columns = [
      { header: 'Müşteri', key: 'customerName', width: 30 },
      { header: '0-30', key: 'current', width: 14, style: this.money },
      { header: '31-60', key: 'days31to60', width: 14, style: this.money },
      { header: '61-90', key: 'days61to90', width: 14, style: this.money },
      { header: '90+', key: 'over90', width: 14, style: this.money },
      { header: 'Toplam', key: 'total', width: 16, style: this.money },
      ...(currency === LEDGER_CURRENCY ? [] : [{ header: 'Birim', key: 'currency', width: 8 }]),
    ];
    rows.forEach((r) => ws.addRow(r));
    this.styleHeader(ws);
    return this.toBuffer(wb);
  }

  async profitLossXlsx(from?: Date, to?: Date, currency = LEDGER_CURRENCY): Promise<Buffer> {
    const pl = await this.financialReports.profitLoss(from, to, currency);
    const wb = new Workbook();
    const ws = wb.addWorksheet('Kar-Zarar');
    ws.columns = [
      { header: 'Kalem', key: 'label', width: 42 },
      { header: currency === LEDGER_CURRENCY ? 'Tutar' : `Tutar (${currency})`, key: 'value', width: 18, style: this.money },
    ];
    const rows: [string, number][] = [
      ['İşleme geliri', pl.processingRevenue],
      ['Satış cirosu', pl.salesTurnover],
      ['Satılan malın maliyeti', pl.materialCost],
      ...(pl.unknownCostRevenue > 0
        ? [['Maliyeti bilinmeyen satış (kâra katılmaz)', pl.unknownCostRevenue] as [string, number]]
        : []),
      ['Satış kârı', pl.salesMargin],
      ['Gelir (işleme + satış kârı)', pl.income],
      ['Giderler', pl.expense],
      ['Yapılan indirimler', pl.discounts],
      ['Net kâr', pl.net],
      ['Dönemdeki satın almalar (bilgi)', pl.purchaseCost],
      ...pl.purchaseCostOther.map((o): [string, number] => [`Kuru bulunamayan alım (${o.currency}, toplama katılmadı)`, o.amount]),
    ];
    rows.forEach(([label, value]) => ws.addRow({ label, value }));
    this.styleHeader(ws);
    return this.toBuffer(wb);
  }

  async comparisonXlsx(r: ComparisonReport): Promise<Buffer> {
    const wb = new Workbook();
    const ws = wb.addWorksheet('Karşılaştırma');
    ws.columns = [
      { header: 'Kalem', key: 'label', width: 24 },
      { header: r.current.label, key: 'current', width: 24, style: this.money },
      { header: r.previous.label, key: 'previous', width: 24, style: this.money },
      { header: 'Fark', key: 'diff', width: 16, style: this.money },
      { header: 'Değişim %', key: 'pct', width: 12 },
    ];
    r.metrics.forEach((m) => {
      const row = ws.addRow(m);
      if (m.kind === 'count') ['current', 'previous', 'diff'].forEach((k) => (row.getCell(k).numFmt = '#,##0'));
    });
    this.styleHeader(ws);
    const tr = wb.addWorksheet(r.trend.unit === 'week' ? 'Haftalar' : 'Aylar');
    tr.columns = [
      { header: r.trend.unit === 'week' ? 'Hafta' : 'Ay', key: 'title', width: 28 },
      ...r.metrics.map((m) => ({ header: m.label, key: m.key, width: 18, ...(m.kind === 'money' ? { style: this.money } : {}) })),
    ];
    [...r.trend.points, { ...r.trend.total, title: 'Toplam' }].forEach((p) => tr.addRow(p));
    this.styleHeader(tr);
    const mv = wb.addWorksheet('Değişenler');
    mv.columns = [
      { header: 'Tür', key: 'kind', width: 14 },
      { header: 'Ad', key: 'name', width: 40 },
      { header: r.current.label, key: 'current', width: 24, style: this.money },
      { header: r.previous.label, key: 'previous', width: 24, style: this.money },
      { header: 'Fark', key: 'diff', width: 16, style: this.money },
    ];
    for (const [kind, rows] of [
      ['Müşteri', r.movers.customers],
      ['Malzeme', r.movers.materials],
      ['İşleme', r.movers.processes],
    ] as const)
      rows.forEach((m) => mv.addRow({ kind, ...m }));
    this.styleHeader(mv);
    return this.toBuffer(wb);
  }

  async stockValueXlsx(warehouseId?: string): Promise<Buffer> {
    const report = await this.inventoryReports.stockValue(warehouseId);
    const wb = new Workbook();
    const ws = wb.addWorksheet('Stok Değeri');
    ws.columns = [
      { header: 'Depo', key: 'warehouseName', width: 28 },
      { header: 'Miktar', key: 'quantity', width: 16 },
      { header: 'Değer', key: 'value', width: 18, style: this.money },
      { header: 'Alış fiyatı olmayan kalem', key: 'unvaluedItems', width: 24 },
    ];
    report.byWarehouse.forEach((w) => ws.addRow(w));
    ws.addRow({ warehouseName: 'TOPLAM', value: report.totalValue, unvaluedItems: report.unvaluedItems });
    this.styleHeader(ws);

    if (report.consignmentByOwner.length) {
      const cs = wb.addWorksheet('Konsinye (Sahip)');
      cs.columns = [
        { header: 'Sahip', key: 'ownerName', width: 28 },
        { header: 'Miktar', key: 'quantity', width: 16 },
        { header: 'Kalem', key: 'itemCount', width: 12 },
      ];
      report.consignmentByOwner.forEach((o) => cs.addRow(o));
      this.styleHeader(cs);
    }
    return this.toBuffer(wb);
  }

  async customerLedgerXlsx(
    customerId: string,
    query: QueryStatementDto = {},
  ): Promise<Buffer> {
    const customer = await this.customersService.findOne(customerId);
    const statement = await this.statement(customerId, query);
    const wb = new Workbook();
    const ws = wb.addWorksheet('Cari Ekstre');
    ws.columns = [
      { header: 'Tarih', key: 'date', width: 14 },
      { header: 'Açıklama', key: 'description', width: 36 },
      { header: 'Borç', key: 'debit', width: 14, style: this.money },
      { header: 'Alacak', key: 'credit', width: 14, style: this.money },
      { header: 'Bakiye', key: 'balance', width: 16, style: this.money },
    ];
    // Dövizli ekstrede her satırın birimi ayrı sütunda.
    if (statement.foreign) ws.columns = [...ws.columns, { header: 'Birim', key: 'currency', width: 8 }];
    // Dönem başı bakiyesi devir satırı olarak en üstte (birim başına bir satır).
    if (statement.hasEarlier) {
      for (const [currency, balance] of balanceRows(statement.opening)) ws.addRow({ description: 'Devir (önceki dönemden bakiye)', balance, currency });
    }
    // Kronolojik sıra ve yürüyen bakiye getStatement'ta hazırlanır.
    statement.entries.forEach((e) =>
      ws.addRow({
        date: trDateText(e.occurredAt),
        description: e.description ?? e.sourceType,
        debit: e.entryType === 'debit' ? Number(e.amount) : null,
        credit: e.entryType === 'credit' ? Number(e.amount) : null,
        balance: Number(e.balanceAfter),
        currency: currencyOf(e.currency),
      }),
    );
    for (const [currency, balance] of balanceRows(statement.closing)) ws.addRow({ description: `${customer.name} — Dönem sonu bakiye`, balance, currency });
    if (statement.total) ws.addRow({ description: totalRow(statement.total)[0], balance: statement.total.amount, currency: statement.total.currency });
    ws.addRow({ description: DOC_DISCLAIMER });
    this.styleHeader(ws);
    return this.toBuffer(wb);
  }

  /**
   * Cari ekstreyi CSV (Excel'de açılabilir, noktalı virgülle ayrılmış) üretir.
   * UTF-8 BOM eklenir ki Excel Türkçe karakterleri doğru göstersin.
   */
  async customerLedgerCsv(
    customerId: string,
    query: QueryStatementDto = {},
  ): Promise<string> {
    const customer = await this.customersService.findOne(customerId);
    const statement = await this.statement(customerId, query);
    // Dövizli ekstrede son sütun satırın birimidir; yalnız TRY olan ekstre eskisi gibi.
    const unit = (c: string): string[] => (statement.foreign ? [c] : []);
    if (query.view === 'daily') {
      const t = dailyTable(statement);
      const pad = (label: string, value: string | number = '') => [label, ...t.headers.slice(2).map(() => ''), value];
      return toCsv([
        [...t.headers, ...unit('Birim')],
        ...t.rows.map((r) => [...r.cells, ...r.amounts.map((v) => v ?? ''), ...unit(r.currency)]),
        ...balanceRows(statement.closing).map(([c, v]) => [...pad(`${customer.name} — Dönem sonu bakiye`, v), ...unit(c)]),
        ...(statement.total ? [[...pad(totalRow(statement.total)[0], statement.total.amount), ...unit(statement.total.currency)]] : []),
        ...(statement.pending.rows.length
          ? balanceRows(statement.pending.totals).map(([c, v]) => [...pad(`${PENDING_TITLE}: ${statement.pending.rows.length} iş`, v), ...unit(c)])
          : []),
        pad(DOC_DISCLAIMER),
      ]);
    }
    // Kalem başına bir satır: Excel'de teklif/malzemeye göre süzülebilir.
    const header = ['Tarih', 'Teklif', 'Malzeme', 'Açıklama', 'Kalem tutarı', 'Borç', 'Alacak', 'Bakiye', ...unit('Birim')];
    const flat = flattenStatement(statement, LEDGER_SOURCE_LABELS);
    const rows: (string | number)[][] = flat
      // Gün ve tür başlıkları Tarih/Malzeme sütunlarında zaten var.
      .filter((r) => r.style !== 'day' && r.style !== 'group')
      .map((r) => [
        r.date ? r.date.split('-').reverse().join('.') : '',
        r.quoteNo,
        r.group,
        r.style === 'line' || r.style === 'sub' ? `  ${r.text}` : r.text,
        r.lineAmount ?? '',
        r.debit ?? '',
        r.credit ?? '',
        r.balance ?? '',
        ...unit(r.currency),
      ]);
    for (const [c, v] of balanceRows(statement.closing)) rows.push(['', '', '', `${customer.name} — Dönem sonu bakiye`, '', '', '', v, ...unit(c)]);
    if (statement.total) rows.push(['', '', '', totalRow(statement.total)[0], '', '', '', statement.total.amount, ...unit(statement.total.currency)]);
    if (statement.pending.rows.length) {
      rows.push(['', '', '', PENDING_TITLE, '', '', '', '']);
      for (const p of statement.pending.rows) {
        rows.push([p.date.split('-').reverse().join('.'), p.quoteNo ?? '', '', `  ${p.text}`, p.amount, '', '', '', ...unit(p.currency)]);
      }
      for (const [c, v] of balanceRows(statement.pending.totals)) rows.push(['', '', '', 'Bekleyen toplam', v, '', '', '', ...unit(c)]);
    }
    rows.push(['', '', '', DOC_DISCLAIMER, '', '', '', '']);
    return toCsv([header, ...rows]);
  }

  // ── Yardımcılar ─────────────────────────────────────────────────────

  private readonly money = { numFmt: '#,##0.00' };

  private styleHeader(ws: import('exceljs').Worksheet): void {
    ws.getRow(1).font = { bold: true };
    ws.getRow(1).eachCell((cell) => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFEFEFEF' },
      };
    });
  }

  private async toBuffer(wb: Workbook): Promise<Buffer> {
    const data = await wb.xlsx.writeBuffer();
    return Buffer.from(data);
  }
}
