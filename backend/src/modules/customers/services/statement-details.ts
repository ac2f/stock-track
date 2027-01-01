/**
 * Ekstre hareketlerinin kaynağından (satış kalemleri / işleme işi / teklif)
 * kalem ayrıntılarını çözer. Kaynağı silinmiş/bulunamayan hareket ayrıntısız
 * kalır ve ekstrede kayıtlı açıklamasıyla görünür.
 */
import { currencyOf } from '../../../common/money/currency';
import { exactUnitPrice } from '../../../common/utils/unit-price';
import { EntityManager, In } from 'typeorm';
import { LedgerSourceType } from '../../../common/enums/ledger-source-type.enum';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';
import { roundMoney, totalAreaM2 } from '../../../common/utils/area.util';
import { isSimpleCatalog } from '../../../common/shop/catalog-mode';
import { Sale } from '../../sales/entities/sale.entity';
import { SaleItem } from '../../sales/entities/sale-item.entity';
import { Quote } from '../../quotes/entities/quote.entity';
import { QuoteItem } from '../../quotes/entities/quote-item.entity';
import { QuoteLineKind } from '../../../common/enums/quote-status.enum';
import { ProcessingJob } from '../../processing/entities/processing-job.entity';
import type { MaterialPlate } from '../../materials/entities/material-plate.entity';
import type {
  StatementEntryDetail,
  StatementEntryLike,
  StatementLine,
  StatementQuoteRef,
} from './statement-view';

type Num = number | string | null | undefined;

const num = (v: Num): number => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};
const positive = (v: Num): number | null => {
  const x = Number(v);
  return v == null || v === '' || !Number.isFinite(x) || x <= 0 ? null : x;
};
/** 1500 → "1500", 3.5 → "3,5" */
const plain = (v: number): string => String(Math.round(v * 100) / 100).replace('.', ',');
const clean = (v?: string | null): string => (v ?? '').trim().replace(/\s+/g, ' ');
const same = (a: string, b: string) => a.toLocaleLowerCase('tr') === b.toLocaleLowerCase('tr');

/** Addaki ebat kalıplarını (3.00x1500.00x3000.00, 1500×1200 mm, (1500×1200 mm)) ayıklar. */
export function stripSizes(name: string): string {
  return clean(
    name
      .replace(/\(?\s*\d+(?:[.,]\d+)?\s*[x×]\s*(?:\d+(?:[.,]\d+)?|—)(?:\s*[x×]\s*(?:\d+(?:[.,]\d+)?|—))?\s*(?:mm)?\s*\)?/gi, ' ')
      .replace(/\[\s*—\s*\]|\s—(?=\s|$)/g, ' '),
  );
}

export function unitLabel(unit?: string | null): string {
  switch (unit) {
    case MeasurementType.AREA:
      return 'm²';
    case MeasurementType.LENGTH:
      return 'm';
    case MeasurementType.WEIGHT:
      return 'kg';
    case MeasurementType.TIME:
      return 'dk';
    default:
      return 'adet';
  }
}

/** Stoklu malzemenin türü ve türden sonra gelen ayrıntısı (marka, renk, kalınlık). */
export function plateParts(
  plate: Pick<MaterialPlate, 'brand' | 'color' | 'colorCode' | 'thicknessMm' | 'name'> & {
    template?: { category?: { name?: string | null } | null } | null;
  },
  simple: boolean,
): { group: string; detail: string } {
  const type = clean(plate.template?.category?.name);
  if (!type) {
    const name = stripSizes(plate.name ?? '');
    const [first, ...rest] = name.split(' ');
    return { group: first || 'Malzeme', detail: rest.join(' ') };
  }
  if (simple) return { group: type, detail: '' };
  const brand = clean(plate.brand);
  const color = [clean(plate.color), clean(plate.colorCode)].filter(Boolean).join(' ');
  const thick = positive(plate.thicknessMm);
  return {
    group: type,
    detail: [brand && !same(brand, type) ? brand : '', color, thick ? `${plain(thick)} mm` : '']
      .filter(Boolean)
      .join(' '),
  };
}

/** Serbest adlı kalem: ilk sözcük tür, kalanı ayrıntı (ebat ayrı gösterildiği için ayıklanır). */
export function freeNameParts(name: string): { group: string; detail: string } {
  const stripped = stripSizes(name) || clean(name) || 'Malzeme';
  const [first, ...rest] = stripped.split(' ');
  return { group: first, detail: rest.join(' ') };
}

const sizeOf = (w: Num, h: Num): string | null => {
  const a = positive(w);
  const b = positive(h);
  return a != null && b != null ? `${plain(a)}×${plain(b)}` : null;
};

/**
 * Satış kaleminin faturalanan ölçüsü: m² kaleminde alan, diğerlerinde miktar. Tutar bundan belirgin büyükse kalem asgari
 * ölçüyle faturalanmıştır, ölçü tutardan bulunur. Birim fiyatın kuruşa yuvarlanmasından doğan fark asgari sayılmaz.
 */
export function billedMeasureOf(it: SaleItem): { measure: number; minimum: boolean } {
  const unit = it.billingUnit ?? it.plate?.measurementType ?? MeasurementType.PIECE;
  const price = num(it.unitPrice);
  const total = num(it.lineTotal);
  const qty = num(it.quantity);
  const w = num(it.widthMm);
  const h = num(it.heightMm);
  const area = unit === MeasurementType.AREA && w > 0 && h > 0 && qty > 0;
  const measured = area ? totalAreaM2(w, h, qty) : qty;
  const minimum = price > 0 && total - measured * price > 0.01 + measured * 0.005;
  return { measure: minimum ? Math.round((total / price) * 1e4) / 1e4 : measured, minimum };
}

export function saleItemLine(it: SaleItem, currency: string, simple: boolean): StatementLine {
  const plate = it.plate ?? null;
  const unit = it.billingUnit ?? plate?.measurementType ?? MeasurementType.PIECE;
  const parts = plate ? plateParts(plate, simple) : freeNameParts(it.itemName ?? '');
  const price = num(it.unitPrice);
  const total = num(it.lineTotal);
  const qty = num(it.quantity);
  const { measure } = billedMeasureOf(it);
  return {
    kind: 'material',
    group: parts.group,
    detail: parts.detail,
    size: unit === MeasurementType.AREA ? sizeOf(it.widthMm, it.heightMm) : null,
    pieces: unit === MeasurementType.AREA && qty > 1 ? qty : null,
    measure,
    unit: unitLabel(unit),
    unitPrice: price,
    amount: total,
    currency,
  };
}

export function jobLine(job: ProcessingJob, simple: boolean): StatementLine {
  const plate = job.plate ?? null;
  const parts = plate ? plateParts(plate, simple) : { group: 'Hizmet', detail: '' };
  const time = job.billingUnit === MeasurementType.TIME;
  const qv = num(job.quantityValue);
  return {
    kind: 'processing',
    group: parts.group,
    detail: parts.detail,
    title: clean(job.title) || 'İşleme',
    size: sizeOf(job.widthMm, job.heightMm),
    pieces: num(job.quantity) > 1 ? num(job.quantity) : null,
    measure: time ? roundMoney(qv * 60) : qv,
    unit: unitLabel(job.billingUnit),
    unitPrice: time ? null : exactUnitPrice(job.quantityValue, job.ratePerUnit, job.laborCost) || null,
    amount: num(job.totalCost),
    currency: job.currency,
    note: clean(job.note) || null,
  };
}

/** Satış kalemlerini teklifin satış kalemleriyle (malzeme, ebat, adet, fiyat) eşleştirip notu taşır. */
export function attachQuoteNotes(
  items: SaleItem[],
  lines: StatementLine[],
  quoteItems: QuoteItem[],
): void {
  const pool = quoteItems.filter((q) => q.lineKind === QuoteLineKind.SALE && clean(q.description));
  const eq = (a: Num, b: Num) => Math.abs(num(a) - num(b)) < 0.005;
  items.forEach((it, i) => {
    const k = pool.findIndex(
      (q) =>
        (it.plateId ? q.plateId === it.plateId : !q.plateId) &&
        eq(q.quantity, it.quantity) &&
        Math.abs(num(q.unitPrice) - num(it.unitPrice)) < 0.00501 &&
        eq(q.widthMm, it.widthMm) &&
        eq(q.heightMm, it.heightMm),
    );
    if (k < 0) return;
    lines[i].note = clean(pool[k].description);
    pool.splice(k, 1);
  });
}

const quoteRef = (q: Quote): StatementQuoteRef => ({
  id: q.id,
  quoteNo: q.quoteNo,
  total: num(q.total),
  currency: q.currency,
});

/** "Teklif TKF-… → satış" gibi otomatik notlar başlıkta zaten var; kalan not etiket olur. */
function saleLabel(note?: string | null, quote?: Quote): string | null {
  const t = clean(note);
  if (!t) return null;
  if (quote && t.includes(quote.quoteNo)) return null;
  return t;
}

export async function loadStatementDetails(
  manager: EntityManager,
  entries: StatementEntryLike[],
  sourceIdOf: (e: StatementEntryLike) => string | null | undefined,
): Promise<Record<string, StatementEntryDetail>> {
  const debit = entries.filter((e) => e.entryType === 'debit' && sourceIdOf(e));
  const saleIds = [
    ...new Set(debit.filter((e) => e.sourceType === LedgerSourceType.SALE).map((e) => sourceIdOf(e)!)),
  ];
  const jobIds = [
    ...new Set(debit.filter((e) => e.sourceType === LedgerSourceType.PROCESSING).map((e) => sourceIdOf(e)!)),
  ];
  if (!saleIds.length && !jobIds.length) return {};
  const simple = isSimpleCatalog();

  const [sales, jobs] = await Promise.all([
    saleIds.length
      ? manager.find(Sale, {
          where: { id: In(saleIds) },
          relations: ['items', 'items.plate', 'items.plate.template'],
          withDeleted: true,
        })
      : Promise.resolve([] as Sale[]),
    jobIds.length
      ? manager.find(ProcessingJob, {
          where: { id: In(jobIds) },
          relations: ['plate', 'plate.template'],
          withDeleted: true,
        })
      : Promise.resolve([] as ProcessingJob[]),
  ]);
  const quoteWhere = [
    ...(saleIds.length ? [{ convertedSaleId: In(saleIds) }] : []),
    ...jobs.filter((j) => j.quoteId).length
      ? [{ id: In(jobs.map((j) => j.quoteId).filter((x): x is string => !!x)) }]
      : [],
  ];
  const quotes = quoteWhere.length
    ? await manager.find(Quote, { where: quoteWhere, relations: ['items'], withDeleted: true })
    : [];
  const quoteBySale = new Map(quotes.filter((q) => q.convertedSaleId).map((q) => [q.convertedSaleId!, q]));
  const quoteById = new Map(quotes.map((q) => [q.id, q]));
  const saleById = new Map(sales.map((s) => [s.id, s]));
  const jobById = new Map(jobs.map((j) => [j.id, j]));

  const out: Record<string, StatementEntryDetail> = {};
  for (const e of debit) {
    const id = sourceIdOf(e)!;
    if (e.sourceType === LedgerSourceType.SALE) {
      const sale = saleById.get(id);
      if (!sale?.items?.length) continue;
      const quote = quoteBySale.get(sale.id);
      const lines = sale.items.map((it) => saleItemLine(it, sale.currency, simple));
      // Satış kalemi not saklamaz: tekliften geldiyse kalem notu teklif kaleminden.
      if (quote?.items?.length) attachQuoteNotes(sale.items, lines, quote.items);
      // KDV / tevkifat vb. farkı: cariye yazılan tutar kalemlerin toplamından farklıysa
      // (yalnız aynı para biriminde; TRY yazılmış eski döviz satışında kur farkı karıştırılmaz).
      const sum = roundMoney(lines.reduce((s, l) => s + l.amount, 0));
      const diff = roundMoney(num(e.amount) - sum);
      if (currencyOf(e.currency) === currencyOf(sale.currency) && Math.abs(diff) >= 0.01) {
        lines.push({
          kind: 'adjust',
          group: 'Vergi ve kesintiler',
          detail: '',
          title: diff > 0 ? 'KDV' : 'Tevkifat / indirim',
          amount: diff,
          currency: sale.currency,
        });
      }
      out[e.id] = {
        quote: quote ? quoteRef(quote) : null,
        label: saleLabel(sale.note, quote),
        lines,
      };
    } else {
      const job = jobById.get(id);
      if (!job) continue;
      const quote = job.quoteId ? quoteById.get(job.quoteId) : undefined;
      const line = jobLine(job, simple);
      // "Teklif TKF-…" notu başlıkta zaten var.
      if (quote && line.note?.includes(quote.quoteNo)) line.note = null;
      out[e.id] = { quote: quote ? quoteRef(quote) : null, lines: [line] };
    }
  }
  return out;
}
