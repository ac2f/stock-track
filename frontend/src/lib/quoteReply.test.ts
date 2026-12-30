import { describe, expect, it } from 'vitest';
import { isReplaced, replyMessage, replyText, revisionPending } from './quoteReply';

describe('değişiklik isteğine yanıt', () => {
  it('istek yalnız gönderilmiş teklifte bekler; yerine yenisi gönderilen kayıp değildir', () => {
    expect(revisionPending({ status: 'sent', customerDecision: 'revision' })).toBe(true);
    expect(revisionPending({ status: 'draft', customerDecision: 'revision' })).toBe(false);
    expect(isReplaced({ status: 'rejected', lostReason: 'replaced' })).toBe(true);
    expect(isReplaced({ status: 'rejected', lostReason: 'price' })).toBe(false);
  });

  it('müşteri ret nedenini ve onaylayabileceğini görür', () => {
    const t = replyText({ kind: 'rejected', note: 'Malzeme fiyatı sabit' });
    expect(t.title).toContain('onaylayabilirsiniz');
    expect(t.note).toBe('Malzeme fiyatı sabit');
    expect(replyText({ kind: 'new_quote', note: null }, 'T-1').title).toContain('T-1');
  });

  it('mesaj yanıta göre yazılır', () => {
    const q = { quoteNo: 'T-1/2', buyerCustomer: undefined, revisionReplyNote: 'Olmaz' };
    expect(replyMessage(q, 'rejected', 'u')).toContain('(Olmaz)');
    expect(replyMessage(q, 'new_quote', 'u')).toContain('T-1/2 numaralı yeni teklif');
  });
});
