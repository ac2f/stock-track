import { EntityManager, In, MoreThan } from 'typeorm';
import { QuoteLineKind } from '../../../common/enums/quote-status.enum';
import { ProcessingStatus } from '../../../common/enums/processing-status.enum';
import { isSimpleCatalog } from '../../../common/shop/catalog-mode';
import { Balances, LEDGER_CURRENCY, currencyOf } from '../../../common/money/currency';
import { roundMoney } from '../../../common/utils/area.util';
import { DocDetail } from '../../../common/utils/doc-detail';
import { ProcessingJob } from '../../processing/entities/processing-job.entity';
import { Quote } from '../../quotes/entities/quote.entity';
import { lineMaterialName } from '../../materials/line-name';
import { jobLine } from './statement-details';
import { lineText, maskDetails, statementDayOf } from './statement-view';

/** Bitmemiş, borcu tamamlanınca yazılacak iş. */
export interface PendingJobRow {
  id: string;
  /** YYYY-MM-DD (Türkiye günü). */
  date: string;
  text: string;
  quoteNo: string | null;
  inProgress: boolean;
  /** İşin kendi biriminde: bakiyeye eklenecek tutar. */
  amount: number;
  currency: string;
}

export interface PendingJobs {
  rows: PendingJobRow[];
  /** Hesap birimindeki (TRY) işlerin toplamı. */
  total: number;
  /** Birim birim toplam ({"TRY": 500, "USD": 100}). */
  totals: Balances;
}

export const PENDING_TITLE = 'Bekleyen işler (henüz borç yazılmadı)';
const OPEN = [ProcessingStatus.PENDING, ProcessingStatus.IN_PROGRESS];

/** Müşterinin henüz borç yazılmamış açık işleri. Bakiyeye ve raporlara girmez; yalnız bilgi olarak gösterilir. */
export async function loadPendingJobs(manager: EntityManager, customerId: string, detail: DocDetail = 'full'): Promise<PendingJobs> {
  const jobs = await manager.find(ProcessingJob, {
    where: { customerId, isBilled: false, billOnCompletion: true, inTotal: false, status: In(OPEN) },
    relations: ['plate', 'plate.template'],
    order: { processedAt: 'ASC', id: 'ASC' },
  });
  const open = jobs.filter((j) => Number(j.baseTotalCost) > 0);
  const quoteIds = [...new Set(open.map((j) => j.quoteId).filter((x): x is string => !!x))];
  const quotes = quoteIds.length ? await manager.find(Quote, { where: { id: In(quoteIds) }, select: { id: true, quoteNo: true }, withDeleted: true }) : [];
  const noOf = new Map(quotes.map((q) => [q.id, q.quoteNo]));
  const simple = isSimpleCatalog();
  const rows = open.map((j) => {
    const quoteNo = (j.quoteId && noOf.get(j.quoteId)) || null;
    const line = jobLine(j, simple);
    // "Teklif TKF-…" otomatik notu ayrı alanda zaten var.
    if (quoteNo && line.note?.includes(quoteNo)) line.note = null;
    const [shown] = maskDetails({ x: { lines: [line] } }, detail).x.lines;
    return {
      id: j.id,
      date: statementDayOf(j.processedAt),
      text: lineText(shown),
      quoteNo,
      inProgress: j.status === ProcessingStatus.IN_PROGRESS,
      amount: roundMoney(Number(j.totalCost)),
      currency: currencyOf(j.currency),
    };
  });
  // Toplam fiyatlı teklifler bütün olarak: içerik ve tek tutar, kalem payı yazılmaz.
  const whole = await manager.find(Quote, {
    where: { buyerCustomerId: customerId, totalOnly: true, totalPending: MoreThan(0) },
    relations: { items: { plate: { template: { category: true } }, template: { category: true } } },
    loadEagerRelations: false,
    withDeleted: true,
    order: { convertedAt: 'ASC', id: 'ASC' },
  });
  for (const q of whole) {
    rows.push({
      id: q.id,
      date: statementDayOf(q.quoteDate ?? q.convertedAt ?? q.createdAt),
      text: [...new Set(q.items.map((i) => lineMaterialName(i, 'Kalem') + (i.lineKind === QuoteLineKind.PROCESSING ? ' işleme' : '')))].join(', '),
      quoteNo: q.quoteNo,
      inProgress: false,
      amount: roundMoney(Number(q.totalPending)),
      currency: currencyOf(q.currency),
    });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date));
  const totals: Balances = {};
  for (const r of rows) totals[r.currency] = roundMoney((totals[r.currency] ?? 0) + r.amount);
  return { rows, total: totals[LEDGER_CURRENCY] ?? 0, totals };
}

/** Müşteriye giden biçim: iş kimliği gitmez. */
export const publicPending = (p: PendingJobs) => ({
  total: p.total,
  totals: p.totals,
  rows: p.rows.map(({ id: _id, ...r }) => r),
});

/** Cari listesi için: müşteri → birim birim bekleyen iş toplamı (yoksa kayıt yok). */
export async function pendingTotals(manager: EntityManager, shopId: string, customerIds: string[]): Promise<Map<string, Balances>> {
  if (!customerIds.length) return new Map();
  const rows: { id: string; cur: string; v: string }[] = await manager.query(
    `SELECT id, cur, SUM(v) AS v FROM (
       SELECT customer_id AS id, currency AS cur, total_cost AS v FROM processing_jobs
        WHERE shop_id = $1 AND customer_id = ANY($2::uuid[]) AND deleted_at IS NULL AND is_billed = false AND in_total = false
          AND bill_on_completion = true AND status IN ('pending', 'in_progress') AND base_total_cost > 0
       UNION ALL
       SELECT buyer_customer_id, currency, total_pending FROM quotes
        WHERE shop_id = $1 AND buyer_customer_id = ANY($2::uuid[]) AND deleted_at IS NULL AND total_pending > 0
     ) x GROUP BY id, cur`,
    [shopId, customerIds],
  );
  const out = new Map<string, Balances>();
  for (const r of rows) out.set(r.id, { ...out.get(r.id), [r.cur]: roundMoney(Number(r.v)) });
  return out;
}
