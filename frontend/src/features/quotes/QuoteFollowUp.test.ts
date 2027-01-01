import { describe, expect, it } from 'vitest';
import { waitingDays } from './QuoteFollowUp';

describe('teklif takip yardımcıları', () => {
  it('yalnız gönderilmiş teklifte bekleme günü', () => {
    const now = Date.parse('2026-12-10T12:00:00Z');
    expect(waitingDays({ status: 'sent', sharedAt: '2026-12-06T12:00:00Z', createdAt: '' } as never, now)).toBe(4);
    expect(waitingDays({ status: 'draft', createdAt: '2026-12-01' } as never, now)).toBeNull();
  });
});
