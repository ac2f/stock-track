import { unitPriceFormat } from '../../../common/utils/unit-price';
import { billedMeasureOf } from '../../customers/services/statement-details';
import {
  dayLabel,
  dailyTable,
  flattenStatement,
  textWithoutTag,
} from '../../customers/services/statement-view';
import { CurrencyService } from '../../currency/currency.service';
import { BalanceTotal, Balances, CURRENCIES, LEDGER_CURRENCY, addBalance, balancesOf, balancesText, currencyOf, docMoney, totalRow } from '../../../common/money/currency';
import { Injectable, Optional } from '@nestjs/common';
import { ShopContext } from '../../../common/shop/shop-context';
import { ShopAccessService } from '../../shops/shop-access.service';
import { trDateText } from '../../../common/utils/tr-day.util';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';
import { LedgerSourceType } from '../../../common/enums/ledger-source-type.enum';
import { SaleItem } from '../../sales/entities/sale-item.entity';
import { SalesService } from '../../sales/sales.service';
import { ProcessingService } from '../../processing/services/processing.service';
import { ProcessingJob } from '../../processing/entities/processing-job.entity';
import { CustomersService } from '../../customers/services/customers.service';
import {
  CustomerStatement,
  QueryStatementDto,
} from '../../customers/dto/query-statement.dto';
import { ExpensesService } from '../../expenses/expenses.service';
import { FinancialReportsService } from '../../reports/services/financial-reports.service';
import { QueryExpenseDto } from '../../expenses/dto/expense.dto';
import { SettingsService } from '../../settings/settings.service';
import { DOC_DISCLAIMER, DocModel, Party, Section } from './document-model';
import { OwnerMaterialsService } from '../../stock/owner-materials.service';
import { ownerMaterialsDoc } from './owner-materials-doc';
import { hasVat, vatFootRows } from './vat-rows';
import type { ComparisonReport } from '../../reports/services/comparison.service';
import { PENDING_TITLE } from '../../customers/services/pending-jobs';
import { reportPeriod } from '../../reports/report-period';
import { DocDetail } from '../../../common/utils/doc-detail';
import { lineMaterialName } from '../../materials/line-name';

const LEDGER_SOURCE_LABELS: Record<string, string> = {
  [LedgerSourceType.OPENING]: 'Açılış',
  [LedgerSourceType.PROCESSING]: 'İşleme',
  [LedgerSourceType.SALE]: 'Satış',
  [LedgerSourceType.QUOTE]: 'Teklif',
  [LedgerSourceType.PAYMENT]: 'Ödeme',
  [LedgerSourceType.DISCOUNT]: 'İndirim',
  [LedgerSourceType.MANUAL_ADJUSTMENT]: 'Manuel',
};

const UNIT_LABELS: Record<string, string> = {
  [MeasurementType.AREA]: 'm²',
  [MeasurementType.LENGTH]: 'metre',
  [MeasurementType.PIECE]: 'adet',
  [MeasurementType.WEIGHT]: 'kg',
  [MeasurementType.TIME]: 'saat',
};

const docBalances = (b: Balances): string => balancesText(b, LEDGER_CURRENCY, docMoney);

/** Toplam fiyatlı teklifin satış/iş belgesinde tutar yerine yazılır. */
const TOTAL_IN_QUOTE = 'Tutar teklifin toplamındadır';

/**
 * Tüm belgeleri (satış özeti, iş emri özeti, cari ekstre, gider/işletme raporu)
 * TEK TİP, düzenlenebilir HTML olarak üretir. Tarayıcıda açılır; sağ üstteki
 * "Yazdır / PDF" düğmesi (Ctrl+P) ile PDF olarak kaydedilir. UTF-8 olduğundan
 * Türkçe karakter/yazı tipi sorunu yaşanmaz (pdfkit'in yerini alır).
 */
@Injectable()
export class DocumentHtmlService {
  private readonly money: Intl.NumberFormat;

  constructor(
    private readonly salesService: SalesService,
    private readonly processingService: ProcessingService,
    private readonly customersService: CustomersService,
    private readonly expensesService: ExpensesService,
    private readonly financialReports: FinancialReportsService,
    private readonly settings: SettingsService,
    private readonly ownerMaterials: OwnerMaterialsService,
    @Optional() private readonly access?: ShopAccessService,
    @Optional() private readonly currency?: CurrencyService,
  ) {
    this.money = new Intl.NumberFormat('tr-TR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  // ── Satış özeti ──────────────────────────────────────────────────────
  async saleHtml(saleId: string): Promise<string> {
    const business = await this.settings.getBusinessWithLogo();
    const sale = await this.salesService.findOne(saleId);
    const showDocNo = this.access ? await this.access.advancedFinanceOf(ShopContext.requireShopId()) : true;
    const detail = (await this.settings.getDisplay()).statementDetail;
    const rows = (sale.items ?? []).map((it) => [
      it.plate || it.itemName ? lineMaterialName(it) : it.plateId?.slice(0, 8) ?? '—',
      this.saleMeasure(it, detail),
      ...(sale.inTotal ? [] : [...(detail === 'full' ? [`${unitPriceFormat.format(Number(it.unitPrice))}`] : []), `${this.money.format(Number(it.lineTotal))}`]),
    ]);
    // KDV kapalıysa (vatMode 'none') tek 'Toplam' satırı: belge eskisi gibi basılır.
    const foot: [string, string][] = sale.inTotal
      ? [[TOTAL_IN_QUOTE, '']]
      : hasVat(sale)
      ? [
          ...vatFootRows(sale, (n) => this.cur(n, sale.currency)),
          ['Genel toplam', this.cur(Number(sale.saleTotal), sale.currency)],
          ...(Number(sale.withholdingTotal) > 0
            ? ([
                [
                  'Ödenecek tutar',
                  this.cur(Number(sale.saleTotal) - Number(sale.withholdingTotal), sale.currency),
                ],
              ] as [string, string][])
            : []),
        ]
      : [['Toplam', this.cur(Number(sale.saleTotal), sale.currency)]];
    if (!sale.inTotal) foot.push(...(await this.equivalentRow(Number(sale.saleTotal) - Number(sale.withholdingTotal ?? 0), sale.currency)));
    // Fiş müşteriye verilir: işletme kârı ve malzeme sahibinin payı yazılmaz (raporlarda durur).

    return this.layout({
      business,
      docTitle: 'SATIŞ ÖZETİ — bilgi amaçlıdır',
      pageTitle: `Satış ${sale.id.slice(0, 8)}`,
      meta: [
        // Resmî biçimli numara (SAT-…) yalnız gelişmiş mali özellikler açıkken gösterilir.
        ['Belge No', showDocNo && sale.docNo ? sale.docNo : `#${sale.id.slice(0, 8)}`],
        ['Tarih', this.date(sale.saleDate)],
        ...(sale.dueDate ? ([['Vade', this.date(sale.dueDate)]] as [string, string][]) : []),
      ],
      parties: [this.partyOf('Müşteri', sale.buyerCustomer)],
      sections: [
        {
          headers: ['Kalem', 'Miktar', ...(sale.inTotal ? [] : [...(detail === 'full' ? ['Birim Fiyat'] : []), 'Tutar'])],
          rows,
          foot,
        },
      ],
      note: sale.note,
    });
  }

  // ── İş emri özeti ─────────────────────────────────────────────────────
  async processingHtml(jobId: string): Promise<string> {
    const business = await this.settings.getBusinessWithLogo();
    const job = await this.processingService.findOne(jobId);
    const customer = job.customerId
      ? await this.customersService.findOne(job.customerId)
      : null;
    const unit = UNIT_LABELS[job.billingUnit] ?? 'adet';
    const detail = (await this.settings.getDisplay()).statementDetail;
    const hideMeasure = detail === 'total' && job.billingUnit !== MeasurementType.PIECE;
    const foot: [string, string][] = [
      ['İşçilik', this.cur(Number(job.laborCost), job.currency)],
    ];
    if (Number(job.extraCost) > 0) {
      foot.push(['Ek maliyet', this.cur(Number(job.extraCost), job.currency)]);
    }
    const discount = Number(job.laborCost) + Number(job.extraCost) - Number(job.totalCost);
    if (discount > 0.004) foot.push(['İndirim', `−${this.cur(discount, job.currency)}`]);
    foot.push(['Genel toplam', this.cur(Number(job.totalCost), job.currency)], ...(await this.equivalentRow(Number(job.totalCost), job.currency)));
    if (job.inTotal) foot.splice(0, foot.length, [TOTAL_IN_QUOTE, '']);

    return this.layout({
      business,
      docTitle: 'İŞ EMRİ ÖZETİ',
      pageTitle: `İşleme ${job.id.slice(0, 8)}`,
      meta: [
        ['Belge No', `#${job.id.slice(0, 8)}`],
        ['Tarih', this.date(job.processedAt)],
      ],
      parties: customer ? [this.partyOf('Müşteri', customer)] : [],
      sections: [
        {
          headers: ['Malzeme', hideMeasure ? 'Miktar' : 'Ölçü', ...(job.inTotal ? [] : [...(detail === 'full' ? ['Birim Fiyat'] : []), 'İşçilik'])],
          rows: [
            [
              job.plate ? lineMaterialName(job) : job.title ?? job.plateId?.slice(0, 8) ?? 'Hizmet',
              hideMeasure
                ? this.jobPieces(job).replace(/ · $/, '') || '1 adet'
                : `${this.jobPieces(job)}${this.measureText(job.quantityValue)} ${unit}`,
              ...(job.inTotal
                ? []
                : [...(detail === 'full' ? [`${this.money.format(Number(job.ratePerUnit))}/${unit}`] : []), `${this.money.format(Number(job.laborCost))}`]),
            ],
          ],
          foot,
        },
      ],
      note: job.note,
    });
  }

  // ── Cari hesap ekstresi ─────────────────────────────────────────────
  async customerStatementHtml(
    customerId: string,
    query: QueryStatementDto = {},
  ): Promise<string> {
    return this.layout(await this.customerStatementDoc(customerId, query));
  }

  /** Müşterinin sizdeki malzemesi (döküm); ekrandaki listeyle aynı hesap. */
  async ownerMaterialsDoc(customerId: string): Promise<DocModel> {
    const [business, customer, view] = await Promise.all([
      this.settings.getBusinessWithLogo(),
      this.customersService.findOne(customerId),
      this.ownerMaterials.forCustomer(customerId),
    ]);
    return ownerMaterialsDoc(business, customer, view, new Date());
  }

  async ownerMaterialsHtml(customerId: string): Promise<string> {
    return this.layout(await this.ownerMaterialsDoc(customerId));
  }

  /** Ekstrenin içeriği: HTML ve PDF aynı modelden üretilir. */
  async customerStatementDoc(
    customerId: string,
    query: QueryStatementDto = {},
  ): Promise<DocModel> {
    const business = await this.settings.getBusinessWithLogo();
    const customer = await this.customersService.findOne(customerId);
    // Varsayılan dönem: borcun en son kapandığı andan bugüne (kronolojik,
    // bakiyesi yeniden yürütülmüş). Dönem başı bakiyesi devir satırı olur.
    const statement = await this.customersService.getStatement(customerId, {
      ...query,
      detail: query.detail ?? (await this.settings.getDisplay()).statementDetail,
    });

    // Gün → teklif/satış grubu → malzeme türü → kalem (ekrandakiyle aynı yapı).
    const flat = flattenStatement(statement, LEDGER_SOURCE_LABELS, LEDGER_CURRENCY);
    // Yalnız hesap biriminde hareket varsa tutarlar sembolsüz; dövizli ekstrede her tutar kendi birimiyle.
    const m = (v: number | null, currency: string) => (v == null ? '' : statement.foreign ? docMoney(v, currency) : this.money.format(v));
    const rows = flat.map((r) => [
      r.style === 'opening' && r.date ? `${r.text} · ${dayLabel(r.date).split(' ')[0]}` : textWithoutTag(r),
      m(r.lineAmount, r.currency),
      m(r.debit, r.currency),
      m(r.credit, r.currency),
      statement.foreign && r.balances ? docBalances(r.balances) : m(r.balance, r.currency),
    ]);
    const rowStyles = flat.map((r) => r.style);
    const rowTags = flat.map((r) => r.tag);

    // Dönemin toplam borç/alacağı (devir satırı hariç).
    const sum = (type: 'debit' | 'credit') =>
      statement.entries
        .filter((e) => e.entryType === type)
        .reduce((s, e) => addBalance(s, currencyOf(e.currency), Number(e.amount)), {} as Balances);

    const foot: [string, string][] = [
      ['Dönem borç toplamı', docBalances(sum('debit'))],
      ['Dönem alacak toplamı', docBalances(sum('credit'))],
      ['Dönem sonu bakiye', docBalances(statement.closing)],
      ...this.totalRow(statement.total, Object.keys(statement.closing).length > 1),
    ];
    const daily = query.view === 'daily' ? dailyTable(statement) : null;

    return {
      business,
      docTitle: 'CARİ HESAP EKSTRESİ',
      pageTitle: `Ekstre ${customer.name}`,
      meta: [
        ['Tarih', this.date(new Date())],
        ['Dönem', this.statementPeriodLabel(statement)],
      ],
      parties: [this.partyOf('Cari', customer)],
      sections: [
        ...((daily
        ? [
            {
              headers: daily.headers,
              aligns: daily.headers.map((_, i) => (i < 2 ? 'left' : 'right')),
              rows: daily.rows.map((r) => [...r.cells, ...r.amounts.map((v) => m(v, r.currency))]),
              emphasizeLast: true,
              foot,
            },
          ]
        : [
        {
          headers: ['Açıklama', 'Kalem', 'Borç', 'Alacak', 'Bakiye'],
          aligns: ['left', 'right', 'right', 'right', 'right'],
          rows,
          rowStyles,
          rowTags,
          emphasizeLast: true,
          foot,
        },
      ]) as Section[]),
        ...this.pendingSections(statement, balancesOf(customer), query.view === 'daily'),
      ],
    };
  }

  /** Raporun birimi: istenen geçerliyse o, yoksa işletmenin ana para birimi. */
  async reportUnit(wanted?: string): Promise<string> {
    const ok = wanted && (CURRENCIES as readonly string[]).includes(wanted);
    return (await this.currency?.reportUnit(ok ? wanted : undefined)) ?? LEDGER_CURRENCY;
  }

  /** Hesap birimi dışındaki raporun başlığında birimi ve çevirme kuralı yazar. */
  private unitMeta(currency: string): [string, string][] {
    return currency === LEDGER_CURRENCY ? [] : [['Para birimi', `${currency} (geçmiş tutarlar işlem günü kuruyla)`]];
  }

  /** Tutarın karşılığı; gerekmiyorsa satır yok. */
  private totalRow(t: BalanceTotal | null | undefined, sum = false): [string, string][] {
    return t ? [totalRow(t, sum ? 'Toplam karşılığı' : undefined)] : [];
  }

  /** Belge toplamının altına yazılacak karşılık satırı (ayar: "karşılık yazsın"). */
  private async equivalentRow(amount: number, currency: string): Promise<[string, string][]> {
    return this.totalRow(await this.currency?.equivalent(amount, currency));
  }

  /** Bekleyen işler: borca girmeyen, iş bitince yazılacak tutarlar ayrı bölümde (yoksa bölüm çıkmaz). */
  private pendingSections(s: CustomerStatement, balance: Balances, daily: boolean): Section[] {
    const { rows, totals } = s.pending;
    if (!rows.length) return [];
    return [
      {
        title: PENDING_TITLE,
        headers: ['Tarih', 'İş', 'Tutar'],
        aligns: ['left', 'left', 'right'],
        rows: daily
          ? [['', `${rows.length} iş`, s.foreign ? docBalances(totals) : this.money.format(s.pending.total)]]
          : rows.map((r) => [
              r.date.split('-').reverse().join('.'),
              [r.text, r.quoteNo, r.inProgress ? 'yapılıyor' : ''].filter(Boolean).join(' · '),
              s.foreign ? docMoney(r.amount, r.currency) : this.money.format(r.amount),
            ]),
        foot: [
          ['Bekleyen toplam', docBalances(totals)],
          ['İşler bitince toplam bakiye', docBalances(Object.entries(totals).reduce((b, [c, v]) => addBalance(b, c, v), balance))],
        ],
      },
    ];
  }

  /** Ekstre başlığında görünen dönem açıklaması. */
  private statementPeriodLabel(s: CustomerStatement): string {
    const end = s.to ? this.date(s.to) : 'bugün';
    if (s.scope === 'since-settlement' && s.lastSettledAt) {
      return `Son borç kapatma (${this.date(s.lastSettledAt)}) sonrası — ${end}`;
    }
    if (s.scope === 'custom') {
      return `${s.from ? this.date(s.from) : 'başlangıç'} — ${end}`;
    }
    return `Tüm hareketler — ${end}`;
  }

  // ── Gider raporu ────────────────────────────────────────────────────
  async expensesReportHtml(query: QueryExpenseDto): Promise<string> {
    const business = await this.settings.getBusinessWithLogo();
    const list = await this.expensesService.findExpenses({
      ...query,
      page: 1,
      skip: 0,
      limit: 20000, // toplam bütün kayıtlardan hesaplanır; tablo da hepsini göstermeli
    } as QueryExpenseDto);
    const summary = await this.expensesService.summary(query);

    const rows = list.items.map((e) => [
      this.date(e.expenseDate),
      e.category?.name ?? '—',
      e.project?.name ?? '—',
      e.description ?? '',
      this.money.format(Number(e.amount)),
    ]);

    const sections: Section[] = [
      {
        headers: ['Tarih', 'Tür', 'İş / Proje', 'Açıklama', 'Tutar'],
        aligns: ['left', 'left', 'left', 'left', 'right'],
        rows,
        foot: [['Toplam', this.cur(summary.total, business.defaultCurrency)]],
      },
    ];
    if (summary.byCategory.length) {
      sections.push({
        title: 'Türe göre dağılım',
        headers: ['Gider türü', 'Tutar'],
        aligns: ['left', 'right'],
        rows: summary.byCategory.map((c) => [
          c.name ?? '—',
          this.money.format(Number(c.total)),
        ]),
      });
    }

    return this.layout({
      business,
      docTitle: 'GİDER RAPORU',
      pageTitle: 'Gider Raporu',
      meta: [['Dönem', this.period(query.from, query.to)]],
      parties: [],
      sections,
    });
  }

  // ── Mali rapor (kâr/zarar + yaşlandırma) ────────────────────────────
  async financialReportHtml(from?: string, to?: string, currency?: string): Promise<string> {
    const business = await this.settings.getBusinessWithLogo();
    // `to` günü dahil (Türkiye saati); profitLoss bitişi hariç tutar.
    const period = reportPeriod(from, to);
    const fromDate = from ? period.start : undefined;
    const toDate = period.end;
    const cur = await this.reportUnit(currency);
    const pl = await this.financialReports.profitLoss(fromDate, toDate, cur);
    // Geçmiş dönemde yaşlandırma o dönemin son anına göredir; dönem sürüyorsa bugüne göre (ekranla aynı).
    const lastMoment = toDate && toDate.getTime() <= Date.now() ? new Date(toDate.getTime() - 1) : undefined;
    const aging = await this.financialReports.aging(undefined, lastMoment, cur);

    const plRows: [string, number][] = [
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
    ];

    const sections: Section[] = [
      {
        title: 'Kâr / Zarar',
        headers: ['Kalem', 'Tutar'],
        aligns: ['left', 'right'],
        rows: plRows.map(([label, value]) => [
          label,
          this.money.format(value),
        ]),
        foot: [['Net kâr', this.cur(pl.net, cur)]],
      },
      {
        title: 'Satın almalar',
        headers: ['Kalem', 'Tutar'],
        aligns: ['left', 'right'],
        rows: [
          ['Dönemde alınan malzeme (nete girmez; satıldıkça maliyet sayılır)', this.money.format(pl.purchaseCost)],
          ...pl.purchaseCostOther.map((o) => [`Kuru bulunamayan alım (${o.currency}, toplama katılmadı)`, this.money.format(o.amount)]),
        ],
      },
    ];
    if (aging.length) {
      sections.push({
        title: 'Alacak yaşlandırma',
        headers: ['Müşteri', '0-30', '31-60', '61-90', '90+', 'Toplam'],
        aligns: ['left', 'right', 'right', 'right', 'right', 'right'],
        rows: aging.map((a) => [
          a.customerName,
          this.money.format(a.current),
          this.money.format(a.days31to60),
          this.money.format(a.days61to90),
          this.money.format(a.over90),
          this.money.format(a.total),
        ]),
        foot: [
          [
            'Toplam alacak',
            this.cur(
              aging.reduce((s, a) => s + a.total, 0),
              cur,
            ),
          ],
        ],
      });
    }

    return this.layout({
      business,
      docTitle: 'İŞLETME ÖZET RAPORU',
      pageTitle: 'Mali Rapor',
      meta: [['Dönem', this.period(from, to)], ...this.unitMeta(cur)],
      parties: [],
      sections,
    });
  }

  /** Karşılaştırmalı rapor: dönem–önceki dönem, dilim tablosu ve en çok değişenler. */
  async comparisonHtml(r: ComparisonReport): Promise<string> {
    const business = await this.settings.getBusinessWithLogo();
    const count = new Intl.NumberFormat('tr-TR');
    const n = (v: number, kind: string) => (kind === 'count' ? count.format(v) : this.money.format(v));
    const right = (k: number): ('left' | 'right')[] => ['left', ...Array<'right'>(k).fill('right')];
    const movers = (title: string, rows: ComparisonReport['movers']['customers']): Section[] =>
      rows.length
        ? [
            {
              title: `Değişenler: ${title}`,
              headers: ['Ad', r.current.label, r.previous.label, 'Fark'],
              aligns: right(3),
              rows: rows.map((m) => [m.name, this.money.format(m.current), this.money.format(m.previous), `${m.diff > 0 ? '+' : ''}${this.money.format(m.diff)}`]),
            },
          ]
        : [];
    return this.layout({
      business,
      docTitle: 'KARŞILAŞTIRMALI RAPOR',
      pageTitle: `Karşılaştırma ${r.current.label}`,
      meta: [
        ['Dönem', r.current.label],
        ['Karşılaştırılan', r.previous.label],
        ...this.unitMeta(r.currency),
      ],
      parties: [],
      sections: [
        {
          title: 'Karşılaştırma',
          headers: ['Kalem', r.current.label, r.previous.label, 'Fark', '%'],
          aligns: right(4),
          rows: r.metrics.map((m) => [
            m.label,
            n(m.current, m.kind),
            n(m.previous, m.kind),
            `${m.diff > 0 ? '+' : ''}${n(m.diff, m.kind)}`,
            m.pct == null ? '—' : `${m.pct > 0 ? '▲' : m.pct < 0 ? '▼' : ''} %${count.format(Math.abs(m.pct))}`,
          ]),
        },
        {
          title: r.trend.unit === 'week' ? 'Haftalar' : 'Aylar',
          headers: [r.trend.unit === 'week' ? 'Hafta' : 'Ay', 'Ciro', 'Maliyet', 'Gider', 'Net kâr', 'Tahsilat', 'İş'],
          aligns: right(6),
          rows: [...r.trend.points, { ...r.trend.total, title: 'Toplam' }].map((p) => [
            p.title,
            this.money.format(p.revenue),
            this.money.format(p.materialCost),
            this.money.format(p.expenses),
            this.money.format(p.netProfit),
            this.money.format(p.payments),
            count.format(p.jobs),
          ]),
        },
        ...movers('müşteriler', r.movers.customers),
        ...movers('malzemeler', r.movers.materials),
        ...movers('işlemeler', r.movers.processes),
      ],
      note:
        r.unknownCost.current || r.unknownCost.previous
          ? `Alış maliyeti bilinmeyen satış ciroya girer, kâra katılmaz: ${r.current.label} ${this.money.format(r.unknownCost.current)}, ${r.previous.label} ${this.money.format(r.unknownCost.previous)}.`
          : null,
    });
  }

  // ── Ortak HTML düzeni ───────────────────────────────────────────────
  private layout(opts: DocModel): string {
    const metaHtml = opts.meta
      .map(([k, v]) => `<div class="muted">${esc(k)}: ${esc(v)}</div>`)
      .join('\n');

    const partiesHtml = opts.parties.length
      ? `<div class="parties">${opts.parties
          .map(
            (p) =>
              `<div><div class="label">${esc(p.label)}</div>${p.lines
                .map((l, i) =>
                  i === 0
                    ? `<div style="font-weight:600;">${esc(l)}</div>`
                    : `<div class="muted">${esc(l)}</div>`,
                )
                .join('')}</div>`,
          )
          .join('')}</div>`
      : '';

    const sectionsHtml = opts.sections
      .map((s) => this.section(s))
      .join('\n');

    const noteHtml = opts.note
      ? `<div class="note">${esc(opts.note)}</div>`
      : '';

    return `<!DOCTYPE html>
<html lang="tr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${esc(opts.pageTitle)}</title>
    <style>
      * { box-sizing: border-box; }
      body { font-family: 'Segoe UI', Arial, sans-serif; color: #1e293b; margin: 0; padding: 32px; font-size: 13px; }
      .sheet { max-width: 800px; margin: 0 auto; }
      .head { display: flex; justify-content: space-between; align-items: flex-start; }
      h1 { font-size: 22px; margin: 0 0 4px; }
      .muted { color: #64748b; }
      .meta { text-align: right; font-size: 12px; }
      .parties { display: flex; gap: 24px; margin: 24px 0; }
      .parties > div { flex: 1; }
      .label { font-size: 11px; text-transform: uppercase; color: #94a3b8; letter-spacing: .04em; }
      h2.section { font-size: 13px; text-transform: uppercase; color: #475569; margin: 22px 0 0; }
      table { width: 100%; border-collapse: collapse; margin-top: 12px; }
      th, td { padding: 8px 6px; text-align: left; border-bottom: 1px solid #e2e8f0; }
      th { font-size: 11px; text-transform: uppercase; color: #64748b; }
      td.num, th.num { text-align: right; }
      tfoot td { border: 0; padding-top: 6px; }
      .total-row td { font-weight: 700; font-size: 15px; border-top: 2px solid #1e293b; }
      .disclaimer { margin-top: 28px; padding-top: 8px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #94a3b8; }
      tr.rs-day td { background: #e2e8f0; font-weight: 700; color: #0f172a; border-bottom: 0; padding-top: 7px; padding-bottom: 7px; }
      tr.rs-opening td { background: #f8fafc; font-style: italic; color: #475569; }
      tr.rs-block td { font-weight: 700; color: #1e3a8a; background: #eff6ff; border-bottom: 0; }
      tr.rs-entry td { font-weight: 600; }
      tr.rs-group td { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: #475569; border-bottom: 0; padding: 6px 6px 2px 18px; }
      tr.rs-line td { border-bottom: 1px dotted #e2e8f0; padding-top: 4px; padding-bottom: 4px; color: #334155; }
      tr.rs-line td:first-child { padding-left: 30px; }
      .tag { display: inline-block; min-width: 68px; font-weight: 700; color: #1d4ed8; }
      .tag-m { color: #b45309; }
      tr.rs-sub td { font-size: 12px; color: #64748b; border-bottom: 0; padding-top: 2px; padding-bottom: 2px; }
      tr.rs-sub td:first-child { padding-left: 24px; }
      .note { margin-top: 18px; color: #475569; white-space: pre-wrap; }
      .print-btn { position: fixed; top: 16px; right: 16px; background: #2563eb; color: #fff; border: 0; border-radius: 8px; padding: 8px 14px; font-size: 13px; cursor: pointer; }
      /* Dar ekranda düğme belge başlığının üstüne binmesin. */
      @media screen and (max-width: 1080px) { body { padding-top: 64px; } }
      @media print { .print-btn { display: none; } body { padding: 0; } }
    </style>
  </head>
  <body>
    <button class="print-btn" onclick="window.print()">Yazdır / PDF</button>
    <div class="sheet">
      <div class="head">
        <div>
          ${logoImg(opts.business.logoPng)}
          <h1>${esc(opts.business.name || 'StockTrack')}</h1>
          <div class="muted">${esc(opts.business.phone || '')}</div>
          <div class="muted">${esc(opts.business.address || '')}</div>
        </div>
        <div class="meta">
          <div style="font-size:16px;font-weight:700;">${esc(opts.docTitle)}</div>
          ${metaHtml}
        </div>
      </div>
      ${partiesHtml}
      ${sectionsHtml}
      ${noteHtml}
      <div class="disclaimer">${esc(DOC_DISCLAIMER)}</div>
    </div>
  </body>
</html>`;
  }

  private section(s: Section): string {
    const aligns =
      s.aligns ?? s.headers.map((_, i) => (i === 0 ? 'left' : 'right'));
    const title = s.title
      ? `<h2 class="section">${esc(s.title)}</h2>`
      : '';
    const head = s.headers
      .map((h, i) => `<th class="${aligns[i] === 'right' ? 'num' : ''}">${esc(h)}</th>`)
      .join('');
    const body = s.rows.length
      ? s.rows
          .map(
            (r, ri) =>
              `<tr${s.rowStyles?.[ri] ? ` class="rs-${s.rowStyles[ri]}"` : ''}>${r
                .map(
                  (c, i) =>
                    `<td class="${aligns[i] === 'right' ? 'num' : ''}"${
                      s.emphasizeLast && i === r.length - 1
                        ? ' style="font-weight:600;"'
                        : ''
                    }>${i === 0 && s.rowTags?.[ri] ? `<span class="tag${s.rowTags[ri] === 'Malzeme' ? ' tag-m' : ''}">${esc(s.rowTags[ri]!)}</span>` : ''}${esc(String(c))}</td>`,
                )
                .join('')}</tr>`,
          )
          .join('')
      : `<tr><td colspan="${s.headers.length}" class="muted" style="text-align:center;padding:14px;">Kayıt yok.</td></tr>`;

    let foot = '';
    if (s.foot?.length) {
      const span = s.headers.length - 1;
      foot =
        '<tfoot>' +
        s.foot
          .map(
            ([label, value], idx) =>
              `<tr class="${idx === s.foot!.length - 1 ? 'total-row' : ''}">` +
              `<td colspan="${span}" class="num muted">${esc(label)}</td>` +
              `<td class="num">${esc(value)}</td></tr>`,
          )
          .join('') +
        '</tfoot>';
    }

    return `${title}<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${foot}</table>`;
  }

  private partyOf(
    label: string,
    party: {
      name: string;
      companyName?: string | null;
      phone?: string | null;
      taxNumber?: string | null;
    },
  ): Party {
    const lines = [party.name];
    if (party.companyName) lines.push(party.companyName);
    if (party.phone) lines.push(`Tel: ${party.phone}`);
    if (party.taxNumber) lines.push(`VKN: ${party.taxNumber}`);
    return { label, lines };
  }

  private cur(value: number, currency: string): string {
    return `${this.money.format(value)} ${currency}`;
  }

  private date(d: Date | string): string {
    return trDateText(d);
  }

  private period(from?: string, to?: string): string {
    if (!from && !to) return 'Tüm zamanlar';
    return `${from ? this.date(from) : '…'} – ${to ? this.date(to) : '…'}`;
  }

  /** Satış kaleminin faturalanan ölçüsü: miktar × birim fiyat = tutar tutsun (m² satışta adet değil alan). */
  private saleMeasure(it: SaleItem, detail: DocDetail = 'full'): string {
    const unit = it.billingUnit ?? it.plate?.measurementType ?? MeasurementType.PIECE;
    const qty = Number(it.quantity);
    const pieces = `${this.num(qty)} ${UNIT_LABELS[MeasurementType.PIECE]}`;
    const w = Number(it.widthMm) || 0;
    const h = Number(it.heightMm) || 0;
    if (detail === 'total' && unit !== MeasurementType.PIECE) return unit === MeasurementType.AREA && w && h ? pieces : '';
    const { measure, minimum } = billedMeasureOf(it);
    const text = `${this.measureText(measure)} ${UNIT_LABELS[unit] ?? 'adet'}${minimum ? ' (asgari)' : ''}`;
    return unit === MeasurementType.AREA && w && h ? `${pieces} · ${text}` : text;
  }

  /** Birden çok parçalı işte adet: "10 adet · " (malzemesiz işte miktar zaten ölçünün kendisidir). */
  private jobPieces(job: ProcessingJob): string {
    const qty = Number(job.quantity) || 0;
    const separate = job.billingUnit !== MeasurementType.PIECE && !(job.billingUnit === MeasurementType.LENGTH && job.lengthM == null);
    return job.plateId && qty > 1 && separate ? `${this.num(qty)} adet · ` : '';
  }

  /** Ölçü dört haneye kadar yazılır: 0,0225 m² "0,02" görünürse çarpım tutmaz. */
  private measureText(value: number | string): string {
    return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 4 }).format(Number(value));
  }

  private num(value: number | string): string {
    const n = Number(value);
    return Number.isInteger(n) ? String(n) : this.money.format(n);
  }
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Logo (PNG) belgeye gömülü img olarak girer: ek istek ve yetkilendirme gerekmez. */
export function logoImg(png?: Buffer | null): string {
  if (!png?.length) return '';
  return `<img src="data:image/png;base64,${png.toString('base64')}" alt="" style="width:64px;height:64px;object-fit:contain;display:block;margin-bottom:6px;" />`;
}
