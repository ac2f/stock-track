import { describe, expect, it } from 'vitest';
import { shareText, waitingDays } from './QuoteFollowUp';

describe('teklif takip yardımcıları', () => {
  it('hazır mesajda tarih ya da güncelleme tarihi', () => {
    const q = { quoteNo: 'T-1', total: 100, currency: 'TRY', buyerCustomer: { name: 'Ali' } } as never;
    const at = { url: 'https://x/t', date: '2026-12-12T09:00:00Z', revisedAt: null };
    expect(shareText(q, at)).toContain('T-1 numaralı 12.12.2026 tarihli teklifiniz hazır');
    expect(shareText(q, { ...at, revisedAt: '2026-12-15T09:00:00Z' })).toContain('teklifiniz 15.12.2026 tarihinde güncellendi');
  });
  it('yalnız gönderilmiş teklifte bekleme günü', () => {
    const now = Date.parse('2026-12-10T12:00:00Z');
    expect(waitingDays({ status: 'sent', sharedAt: '2026-12-06T12:00:00Z', createdAt: '' } as never, now)).toBe(4);
    expect(waitingDays({ status: 'draft', createdAt: '2026-12-01' } as never, now)).toBeNull();
  });
});
