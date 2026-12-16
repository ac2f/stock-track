import { describe, expect, it } from 'vitest';
import { canRepriceQuote, mmss } from './PriceEditWindow';

const now = Date.parse('2026-12-16T12:00:00Z');
const win = { open: true, scopeDays: 3 };

describe('canRepriceQuote', () => {
  it('açık pencere + son 3 günde onaylı teklif', () => {
    expect(canRepriceQuote({ status: 'converted', acceptedAt: '2026-12-14T12:00:00Z', createdAt: '2026-12-01' } as never, win, now)).toBe(true);
  });
  it('3 günden eski, taslak ya da kapalı pencere: hayır', () => {
    expect(canRepriceQuote({ status: 'accepted', acceptedAt: '2026-12-12T11:00:00Z', createdAt: '' } as never, win, now)).toBe(false);
    expect(canRepriceQuote({ status: 'draft', createdAt: '2026-12-16' } as never, win, now)).toBe(false);
    expect(canRepriceQuote({ status: 'accepted', acceptedAt: '2026-12-16T10:00:00Z', createdAt: '' } as never, { open: false, scopeDays: 3 }, now)).toBe(false);
  });
  it('onay tarihi yoksa dönüşüm, sonra güncelleme tarihi', () => {
    expect(canRepriceQuote({ status: 'converted', convertedAt: '2026-12-15T00:00:00Z', createdAt: '2026-01-01' } as never, win, now)).toBe(true);
  });
  it('mm:ss', () => expect(mmss(605)).toBe('10:05'));
});
