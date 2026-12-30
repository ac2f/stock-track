import { QuoteStatus } from '../../common/enums/quote-status.enum';
import { assertNotReplaced, assertReplaceable, replacementNo, REPLACED, revisionPending } from './quote-reply';

describe('değişiklik isteğine yanıt', () => {
  it('yerine verilen teklifin numarası sırayla artar, benzer numarayla karışmaz', () => {
    expect(replacementNo('TKF-2026-0042', [])).toBe('TKF-2026-0042/2');
    expect(replacementNo('TKF-2026-0042/2', ['TKF-2026-0042/2'])).toBe('TKF-2026-0042/3');
    expect(replacementNo('TKF-2026-0042', ['TKF-2026-0042/2', 'TKF-2026-0042/10'])).toBe('TKF-2026-0042/11');
    expect(replacementNo('TKF-2026-0042', ['TKF-2026-00421/5'])).toBe('TKF-2026-0042/2');
  });

  it('istek yalnız gönderilmiş teklifte bekler', () => {
    expect(revisionPending({ status: QuoteStatus.SENT, customerDecision: 'revision' })).toBe(true);
    expect(revisionPending({ status: QuoteStatus.SENT, customerDecision: null })).toBe(false);
    expect(revisionPending({ status: QuoteStatus.REJECTED, customerDecision: 'revision' })).toBe(false);
  });

  it('yerine yenisi gönderilen teklif değişmez, reddedilen değişir', () => {
    expect(() => assertNotReplaced({ status: QuoteStatus.REJECTED, lostReason: REPLACED })).toThrow('yeni teklif');
    expect(() => assertNotReplaced({ status: QuoteStatus.REJECTED, lostReason: 'price' })).not.toThrow();
  });

  it('müşteri eskisini onayladıysa yenisi yerine geçmez', () => {
    expect(() => assertReplaceable({ status: QuoteStatus.CONVERTED, quoteNo: '1' })).toThrow('onayladı');
    expect(() => assertReplaceable({ status: QuoteStatus.SENT, quoteNo: '1' })).not.toThrow();
    expect(() => assertReplaceable(null)).not.toThrow();
  });
});
