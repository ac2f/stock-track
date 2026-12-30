import { EntityManager, In, MoreThan } from 'typeorm';
import { QuoteLineKind } from '../../../common/enums/quote-status.enum';
import { ProcessingStatus } from '../../../common/enums/processing-status.enum';
import { isSimpleCatalog } from '../../../common/shop/catalog-mode';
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
  /** Ana para biriminde: bakiyeye eklenecek tutar. */
  amount: number;
}

export interface PendingJobs {
  rows: PendingJobRow[];
  total: number;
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
      amount: roundMoney(Number(j.baseTotalCost)),
    };
  });
  // Toplam fiyatlı teklifler bütün olarak: içerik ve tek tutar, kalem payı yazılmaz.
  const totals = await manager.find(Quote, {
    where: { buyerCustomerId: customerId, totalOnly: true, totalPending: MoreThan(0) },
    relations: { items: { plate: { template: { category: true } }, template: { category: true } } },
    loadEagerRelations: false,
    withDeleted: true,
    order: { convertedAt: 'ASC', id: 'ASC' },
  });
  for (const q of totals) {
    rows.push({
      id: q.id,
      date: statementDayOf(q.quoteDate ?? q.convertedAt ?? q.createdAt),
      text: [...new Set(q.items.map((i) => lineMaterialName(i, 'Kalem') + (i.lineKind === QuoteLineKind.PROCESSING ? ' işleme' : '')))].join(', '),
      quoteNo: q.quoteNo,
      inProgress: false,
      amount: roundMoney(Number(q.totalPending)),
    });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date));
  return { rows, total: roundMoney(rows.reduce((s, r) => s + r.amount, 0)) };
}

/** Müşteriye giden biçim: iş kimliği gitmez. */
export const publicPending = (p: PendingJobs) => ({
  total: p.total,
  rows: p.rows.map(({ id: _id, ...r }) => r),
});

/** Cari listesi için: müşteri → bekleyen iş toplamı (yoksa kayıt yok). */
export async function pendingTotals(manager: EntityManager, shopId: string, customerIds: string[]): Promise<Map<string, number>> {
  if (!customerIds.length) return new Map();
  const rows: { id: string; v: string }[] = await manager.query(
    `SELECT id, SUM(v) AS v FROM (
       SELECT customer_id AS id, base_total_cost AS v FROM processing_jobs
        WHERE shop_id = $1 AND customer_id = ANY($2::uuid[]) AND deleted_at IS NULL AND is_billed = false AND in_total = false
          AND bill_on_completion = true AND status IN ('pending', 'in_progress') AND base_total_cost > 0
       UNION ALL
       SELECT buyer_customer_id, total_pending FROM quotes
        WHERE shop_id = $1 AND buyer_customer_id = ANY($2::uuid[]) AND deleted_at IS NULL AND total_pending > 0
     ) x GROUP BY id`,
    [shopId, customerIds],
  );
  return new Map(rows.map((r) => [r.id, roundMoney(Number(r.v))]));
}
