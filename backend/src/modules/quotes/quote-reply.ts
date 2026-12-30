import { BadRequestException, ConflictException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { QuoteStatus } from '../../common/enums/quote-status.enum';
import { ShopContext } from '../../common/shop/shop-context';
import { Quote } from './entities/quote.entity';
import type { QuoteAnswer } from './entities/quote-version.entity';

/** İşletmenin müşterinin değişiklik isteğine yanıtı; müşteri aynı bağlantıda görür. */
export type RevisionReply = 'accepted' | 'rejected' | 'new_quote';

/** Yerine yeni teklif verilen teklifin kapanış nedeni: kayıp sayılmaz. */
export const REPLACED = 'replaced';

export const NO_REPLY = { revisionReply: null, revisionReplyNote: null, revisionRepliedAt: null };
export const NO_DECISION = { customerDecision: null, customerDecisionNote: null, customerDecidedAt: null };

/** Yanıt bekleyen değişiklik isteği var mı? */
export const revisionPending = (q: Pick<Quote, 'status' | 'customerDecision'>): boolean =>
  q.status === QuoteStatus.SENT && q.customerDecision === 'revision';

/** Yerine verilen teklifin numarası: 1042 → 1042/2 → 1042/3. */
export function replacementNo(oldNo: string, taken: string[]): string {
  const base = oldNo.replace(/\/\d+$/, '');
  const used = taken.filter((n) => n.startsWith(`${base}/`)).map((n) => Number(n.slice(base.length + 1)) || 0);
  return `${base}/${Math.max(1, ...used) + 1}`;
}

export async function nextReplacementNo(manager: EntityManager, oldNo: string): Promise<string> {
  const base = oldNo.replace(/\/\d+$/, '');
  const rows: { quote_no: string }[] = await manager.query(
    `SELECT quote_no FROM quotes WHERE shop_id = $1 AND LEFT(quote_no, LENGTH($2)) = $2`,
    [ShopContext.requireShopId(), `${base}/`],
  );
  return replacementNo(oldNo, rows.map((r) => r.quote_no));
}

/** Teklif geçmişine satır ekler (bu sırada yazılan müşteri yanıtı silinmesin diye okuyup yazmadan). */
export async function appendAnswer(manager: EntityManager, quoteId: string, log: QuoteAnswer): Promise<void> {
  await manager
    .createQueryBuilder()
    .update(Quote)
    .set({ customerAnswers: () => `COALESCE(customer_answers, '[]'::jsonb) || CAST(:answerLog AS jsonb)` })
    .where('id = :id', { id: quoteId })
    .setParameter('answerLog', JSON.stringify([log]))
    .execute();
}

export const replyLog = (decision: QuoteAnswer['decision'], note?: string | null): QuoteAnswer => ({
  at: ShopContext.now().toISOString(),
  decision,
  note: note?.trim() || null,
  name: null,
});

/** Yerine yeni teklif gönderilmiş teklif artık değişmez. */
export function assertNotReplaced(q: Pick<Quote, 'lostReason' | 'status'>): void {
  if (q.status === QuoteStatus.REJECTED && q.lostReason === REPLACED) {
    throw new BadRequestException('Bu teklifin yerine yeni teklif gönderildi; değişikliği yeni teklifte yapın.');
  }
}

/** Yeni teklif eskisinin yerine geçebilir mi? Müşteri bu arada eskisini onayladıysa geçemez. */
export function assertReplaceable(old: Pick<Quote, 'status' | 'quoteNo'> | null): void {
  if (old && (old.status === QuoteStatus.ACCEPTED || old.status === QuoteStatus.CONVERTED)) {
    throw new ConflictException(`Müşteri bu arada ${old.quoteNo} teklifini onayladı. Yeni teklif gönderilmedi; gerekmiyorsa silin.`);
  }
}

/**
 * Yeni teklif gönderilince eskisinin yerine geçer: müşterideki bağlantı yeni teklifi açar, eskisi geçmişte kapanır.
 * Bir kez çalışır; eski teklifin kilidi altında ve aynı işlemde.
 */
export async function closeReplaced(manager: EntityManager, oldId: string, next: Quote): Promise<void> {
  const row = (id: string) => manager.createQueryBuilder(Quote, 'q').addSelect('q.shareToken').where('q.id = :id', { id }).getOne();
  const old = await row(oldId);
  if (!old || old.replacedById !== next.id || old.lostReason === REPLACED) return;
  assertReplaceable(old);
  const mine = await row(next.id);
  // Jeton benzersizdir: önce eskisinden alınır.
  await manager.update(Quote, old.id, {
    ...NO_DECISION,
    shareToken: null,
    status: QuoteStatus.REJECTED,
    lostReason: REPLACED,
    lostNote: `Yerine ${next.quoteNo} verildi`,
  });
  await appendAnswer(manager, old.id, replyLog('reply_new', next.quoteNo));
  if (old.shareToken && !mine?.shareToken) {
    await manager.update(Quote, next.id, { shareToken: old.shareToken, sharedById: old.sharedById, sharedAt: ShopContext.now() });
  }
}
