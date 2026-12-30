import type { Quote } from '../types';

/** İşletmenin müşterinin değişiklik isteğine yanıtı (bağlantı sayfası ve müşteri paneli). */
export interface QuoteReply {
  kind: 'accepted' | 'rejected' | 'new_quote';
  note: string | null;
  at?: string | null;
}

/** Müşterinin yanıt bekleyen değişiklik isteği var mı? */
export const revisionPending = (q: Pick<Quote, 'status' | 'customerDecision'>): boolean => q.status === 'sent' && q.customerDecision === 'revision';

/** Yerine yeni teklif gönderilmiş teklif: kayıp değildir, artık değişmez. */
export const isReplaced = (q: Pick<Quote, 'status' | 'lostReason'>): boolean => q.status === 'rejected' && q.lostReason === 'replaced';

/** Müşterinin gördüğü yanıt yazısı. */
export function replyText(reply: QuoteReply, replacesNo?: string | null): { title: string; note: string | null; good: boolean } {
  if (reply.kind === 'accepted') return { title: 'Değişiklik isteğiniz kabul edildi; teklifin yeni hali aşağıda.', note: reply.note, good: true };
  if (reply.kind === 'new_quote') {
    return { title: `İsteğiniz üzerine yeni teklif hazırlandı${replacesNo ? `; ${replacesNo} numaralı teklifin yerine geçer` : ''}.`, note: reply.note, good: true };
  }
  return { title: 'Değişiklik isteğiniz kabul edilmedi. Teklif bu haliyle geçerli, dilerseniz onaylayabilirsiniz.', note: reply.note, good: false };
}

/** Yanıttan sonra müşteriye WhatsApp'tan gidecek mesaj. */
export function replyMessage(q: Pick<Quote, 'quoteNo' | 'buyerCustomer' | 'replacesNo' | 'revisionReplyNote'>, kind: QuoteReply['kind'], url: string): string {
  const hi = `Merhaba${q.buyerCustomer?.name ? ` ${q.buyerCustomer.name}` : ''}, `;
  const see = ` Bağlantıdan görüp onaylayabilirsiniz: ${url}`;
  if (kind === 'accepted') return `${hi}${q.quoteNo} numaralı teklifte istediğiniz değişikliği yaptık.${see}`;
  if (kind === 'new_quote') return `${hi}isteğiniz üzerine ${q.quoteNo} numaralı yeni teklifimizi hazırladık.${see}`;
  return `${hi}${q.quoteNo} numaralı teklifte istediğiniz değişikliği yapamıyoruz${q.revisionReplyNote ? ` (${q.revisionReplyNote})` : ''}. Teklifimiz bu haliyle geçerli.${see}`;
}
