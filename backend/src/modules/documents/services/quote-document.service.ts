import { DocDetail } from '../../../common/utils/doc-detail';
import { unitPriceFormat } from '../../../common/utils/unit-price';
import { toCsv } from '../../../common/utils/csv.util';
import { trDateText } from '../../../common/utils/tr-day.util';
import { logoImg } from './document-html.service';
import { readFileSync } from 'fs';
import { join } from 'path';
import { totalRow } from '../../../common/money/currency';
import { CurrencyService } from '../../currency/currency.service';
import { Injectable, Optional } from '@nestjs/common';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';
import { SettingsService } from '../../settings/settings.service';
import { QuoteLineKind, QuoteStatus } from '../../../common/enums/quote-status.enum';
import { quoteLineMeasure } from '../../quotes/quote-measure';
import { QuotesService } from '../../quotes/services/quotes.service';
import { QuoteItem } from '../../quotes/entities/quote-item.entity';
import { Quote } from '../../quotes/entities/quote.entity';
import { vatBreakdownOf } from '../../../common/money/vat-doc';
import { hasVat, vatFootRows } from './vat-rows';
import { QUOTE_DISCLAIMER } from './document-model';
import { lineMaterialName } from '../../materials/line-name';
import { sheetSvg } from './sheet-svg';

const STATUS_LABELS: Record<QuoteStatus, string> = {
  [QuoteStatus.DRAFT]: 'Taslak',
  [QuoteStatus.SENT]: 'Gönderildi',
  [QuoteStatus.ACCEPTED]: 'Kabul',
  [QuoteStatus.REJECTED]: 'Red',
  [QuoteStatus.EXPIRED]: 'Süresi doldu',
  [QuoteStatus.CONVERTED]: 'Dönüştürüldü',
};

/** Ölçü (mm): 1500 → "1.500", 1220,5 → "1.220,5". */
const mm = (v: number) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 }).format(v);

/** Miktar: küçük parçada (0,0225 m²) iki haneye yuvarlanırsa miktar × fiyat tutara çıkmıyordu. */
const qty = (v: number) => new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(v);

const UNIT_LABELS: Record<MeasurementType, string> = {
  [MeasurementType.AREA]: 'm²',
  [MeasurementType.LENGTH]: 'metre',
  [MeasurementType.PIECE]: 'adet',
  [MeasurementType.WEIGHT]: 'kg',
  [MeasurementType.TIME]: 'saat',
};

/**
 * Teklifi DÜZENLENEBİLİR HTML şablonundan (templates/quote.html) üretir ve CSV
 * tablo çıktısı verir. HTML, UTF-8 olduğundan Türkçe karakter sorunu yaşanmaz;
 * tarayıcıda görüntülenip Ctrl+P ile PDF olarak kaydedilebilir.
 */
const KIND_LABELS: Record<string, string> = {
  [QuoteLineKind.SALE]: 'Satış',
  [QuoteLineKind.PROCESSING]: 'İşleme',
  [QuoteLineKind.SERVICE]: 'Hizmet',
};
const KIND_CSV: Record<string, string> = {
  [QuoteLineKind.SALE]: 'Satis',
  [QuoteLineKind.PROCESSING]: 'Isleme',
  [QuoteLineKind.SERVICE]: 'Hizmet',
};

@Injectable()
export class QuoteDocumentService {
  private readonly money: Intl.NumberFormat;

  constructor(
    private readonly quotesService: QuotesService,
    private readonly settings: SettingsService,
    @Optional() private readonly currency?: CurrencyService,
  ) {
    this.money = new Intl.NumberFormat('tr-TR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  /** Teklifin düzenlenebilir şablondan üretilmiş yazdırılabilir HTML'i. */
  async quoteHtml(quoteId: string): Promise<string> {
    const business = await this.settings.getBusinessWithLogo();
    const q = await this.quotesService.findOne(quoteId);
    const tpl = this.loadTemplate();
    const c = q.buyerCustomer;

    const discount = Number(q.discountAmount) || 0;
    const detail = (await this.settings.getDisplay()).quoteDetail;
    const cols = q.totalOnly ? totalOnlyColumns : (html: string) => html;
    const rows = [
      ...(q.items ?? []).map((it, i) => this.row(it, i + 1, detail, q.totalOnly)),
      // Hizmet kombinasyonu indirimi: kalemlerin altında ayrı satır.
      ...(discount > 0
        ? [
            `<tr><td></td><td><strong>${esc(q.discountLabel ?? 'Kombinasyon indirimi')}</strong></td>${'<td></td>'.repeat(DETAIL_COLS[detail])}` +
              `<td class="num">−${this.money.format(discount)}</td></tr>`,
          ]
        : []),
    ].join('\n');

    const equal = await this.currency?.equivalent(Number(q.total) - Number(q.withholdingTotal ?? 0), q.currency);
    const map: Record<string, string> = {
      businessLogo: logoImg(business.logoPng),
      businessName: esc(business.name || 'StockTrack'),
      businessPhone: esc(business.phone || ''),
      businessAddress: esc(business.address || ''),
      quoteNo: esc(q.quoteNo),
      date: this.date(q.quoteDate ?? q.createdAt),
      validUntil: q.validUntil ? this.date(q.validUntil) : '—',
      statusLabel: STATUS_LABELS[q.status] ?? q.status,
      customerName: esc(c?.name ?? '—'),
      customerCompany: esc(c?.companyName ?? ''),
      customerPhone: esc(c?.phone ?? ''),
      rows,
      vatRows: cols(fitColumns(this.vatRows(q), detail)),
      termLine: q.paymentTermDays
        ? `<div class="muted">Ödeme koşulu: ${q.paymentTermDays} gün vade</div>`
        : '',
      subtotal: this.money.format(Number(q.subtotal)),
      total: this.money.format(Number(q.total)),
      currency: esc(q.currency),
      equivalentRow: equal
        ? cols(fitColumns(`<tr><td colspan="5" class="num muted">${esc(totalRow(equal)[0])}</td><td class="num">${esc(totalRow(equal)[1])}</td></tr>`, detail))
        : '',
      note: esc(q.note ?? ''),
      disclaimer: esc(QUOTE_DISCLAIMER),
    };
    return cols(fitColumns(tpl, detail)).replace(/{{(\w+)}}/g, (_, key: string) => map[key] ?? '');
  }

  /** Teklif kalemlerinin CSV (Excel'de açılabilir) tablo çıktısı. */
  async quoteCsv(quoteId: string): Promise<string> {
    const q = await this.quotesService.findOne(quoteId);
    // Strateji sütunu yalnız kullanılan teklifte eklenir: öbür tekliflerin dosyası eskisi gibi kalır.
    const coded = (q.items ?? []).some((it) => it.strategy);
    const header = [
      'Sira',
      'Cins',
      'Malzeme',
      'Birim',
      'Miktar',
      'BirimFiyat',
      'Tutar',
      'ParaBirimi',
      ...(coded ? ['FiyatStratejisi'] : []),
    ];
    const lines = (q.items ?? []).map((it, i) => {
      const m = quoteLineMeasure(it);
      return [
        i + 1,
        KIND_CSV[it.lineKind] ?? it.lineKind,
        lineMaterialName(it, ''),
        UNIT_LABELS[m.unit],
        m.value,
        q.totalOnly ? '' : Number(it.unitPrice),
        q.totalOnly ? '' : Number(it.lineTotal),
        q.currency,
        ...(coded ? [it.strategy?.code ?? ''] : []),
      ];
    });
    if (Number(q.discountAmount) > 0) {
      lines.push(['', 'Indirim', q.discountLabel ?? 'Kombinasyon indirimi', '', '', '', -Number(q.discountAmount), q.currency]);
    }
    if (hasVat(q)) {
      lines.push(['', 'Matrah', '', '', '', '', Number(q.netTotal), q.currency]);
      for (const b of vatBreakdownOf(q.items ?? [])) {
        lines.push(['', 'KDV', `%${b.vatRate}`, '', '', '', b.vat, q.currency]);
      }
      if (Number(q.withholdingTotal) > 0) {
        lines.push(['', 'Tevkifat', '', '', '', '', -Number(q.withholdingTotal), q.currency]);
      }
    }
    lines.push(['', '', '', '', '', '', Number(q.total), q.currency]);
    lines.push(['', QUOTE_DISCLAIMER, '', '', '', '', '', '']);
    // UTF-8 BOM → Excel Türkçe karakterleri doğru gösterir.
    return toCsv([header, ...lines]);
  }

  /** KDV dökümü satırları (KDV kapalıysa boş: belge eski biçimiyle basılır). */
  private vatRows(q: Quote): string {
    const tr = (label: string, value: string) =>
      `<tr><td colspan="5" class="num muted">${esc(label)}</td><td class="num">${value} ${esc(q.currency)}</td></tr>`;
    const rows = vatFootRows(q, (n) => this.money.format(n)).map(([l, v]) => tr(l, v));
    if (rows.length && Number(q.withholdingTotal) > 0) {
      rows.push(tr('Ödenecek tutar', this.money.format(Number(q.total) - Number(q.withholdingTotal))));
    }
    return rows.join('');
  }

  private row(it: QuoteItem, index: number, detail: DocDetail, totalOnly = false): string {
    const kind = KIND_LABELS[it.lineKind] ?? it.lineKind;
    const m = quoteLineMeasure(it);
    const desc = it.description ? ` — ${esc(it.description)}` : '';
    // Tabaka (m²) kaleminde stoktaki tabakadan kullanılan kısmın çizimi (işe dönüşmüşse kesim öncesi ölçü).
    const sheetW = Number(it.sheetWidthMm ?? it.plate?.widthMm) || 0;
    const sheetH = Number(it.sheetHeightMm ?? it.plate?.heightMm) || 0;
    const svg =
      it.plate && it.billingUnit === MeasurementType.AREA
        ? sheetSvg(sheetW, sheetH, Number(it.widthMm ?? sheetW), Number(it.heightMm ?? sheetH), Number(it.quantity) || 1)
        : '';
    const drawing = svg ? `<div class="sheet-wrap">${svg}<span class="muted"> ${mm(sheetW)}×${mm(sheetH)} mm tabakadan</span></div>` : '';
    // Müşteriye yalnız kimlik numarası yazılır; strateji kullanılmadıysa hiçbir şey.
    const code = it.strategy ? `<div class="muted">Fiyat stratejisi: ${esc(it.strategy.code)}</div>` : '';
    return [
      '<tr>',
      `<td>${index}</td>`,
      `<td><strong>${esc(lineMaterialName(it, '—'))}</strong> <span class="muted">(${kind})</span>${desc}${code}${drawing}</td>`,
      ...(detail === 'total'
        ? [`<td class="num">${m.unit === MeasurementType.PIECE ? qty(m.value) : m.unit === MeasurementType.AREA ? qty(Number(it.quantity) || 1) : ''}</td>`]
        : [
            `<td>${UNIT_LABELS[m.unit]}</td>`,
            `<td class="num">${qty(m.value)}${m.minimum ? ' <span class="muted">(asgari)</span>' : ''}</td>`,
          ]),
      ...(detail === 'full' && !totalOnly ? [`<td class="num">${unitPriceFormat.format(Number(it.unitPrice))}</td>`] : []),
      ...(totalOnly ? [] : [`<td class="num">${this.money.format(Number(it.lineTotal))}</td>`]),
      '</tr>',
    ].join('');
  }

  private loadTemplate(): string {
    // dev (src) ve prod (dist) için aynı göreli yol — html asset olarak kopyalanır.
    // Baştaki açıklama yorumu belgeye girmez (içindeki alanlar da dolup teklifi kaynakta ikinci kez yazıyordu).
    return readFileSync(join(__dirname, '..', 'templates', 'quote.html'), 'utf-8').replace(/^\s*<!--[\s\S]*?-->\s*/, '');
  }

  private date(d: Date): string {
    return trDateText(d);
  }
}

/** Malzeme ile Tutar arasında kalan sütun sayısı. */
const DETAIL_COLS: Record<DocDetail, number> = { full: 3, measure: 2, total: 1 };

/** Şablonun başlık ve toplam satırlarını düzeyin sütunlarına uydurur. */
function fitColumns(html: string, detail: DocDetail): string {
  if (detail === 'full') return html;
  const out = html.replace(/<th class="num">\s*Birim Fiyat\s*<\/th>/, '').replace(/colspan="5"/g, `colspan="${DETAIL_COLS[detail] + 2}"`);
  return detail === 'measure' ? out : out.replace(/<th>\s*Birim\s*<\/th>/, '').replace(/>\s*Miktar\s*<\/th>/, '>Adet</th>');
}

/** Toplam fiyatlı teklif: kalem fiyatı ve tutarı sütunları çıkar, toplamlar son sütunda kalır. */
function totalOnlyColumns(html: string): string {
  const drop = /colspan="5"/.test(html) ? 2 : 1;
  return html
    .replace(/<th class="num">\s*Birim Fiyat\s*<\/th>/, '')
    .replace(/<th class="num">\s*Tutar\s*<\/th>/, '')
    .replace(/colspan="(\d)"/g, (_, n: string) => `colspan="${Number(n) - drop}"`);
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
