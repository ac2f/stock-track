import { describe, expect, it } from 'vitest';
import { waitingDays, waPhone } from './QuoteFollowUp';

describe('teklif takip yardımcıları', () => {
  it('wa.me telefon biçimi', () => {
    expect(waPhone('0532 111 22 33')).toBe('905321112233');
    expect(waPhone('5321112233')).toBe('905321112233');
    expect(waPhone('+90 532 111 22 33')).toBe('905321112233');
    expect(waPhone(null)).toBe('');
  });
  it('yalnız gönderilmiş teklifte bekleme günü', () => {
    const now = Date.parse('2026-12-10T12:00:00Z');
    expect(waitingDays({ status: 'sent', sharedAt: '2026-12-06T12:00:00Z', createdAt: '' } as never, now)).toBe(4);
    expect(waitingDays({ status: 'draft', createdAt: '2026-12-01' } as never, now)).toBeNull();
  });
});
