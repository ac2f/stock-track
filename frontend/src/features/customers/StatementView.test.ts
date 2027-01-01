import { describe, expect, it } from 'vitest';
import { dayTitle, fallbackDays, splitLegacy } from './StatementView';

describe('ekstre görünümü', () => {
  it('eski açıklama kalemlere bölünür', () => {
    expect(splitLegacy('Satış (Teklif TKF-1 → satış): A 1 m²; B 2 adet')).toEqual({
      head: 'Satış (Teklif TKF-1 → satış)',
      items: ['A 1 m²', 'B 2 adet'],
    });
    expect(splitLegacy('Satış: A 1 m²').items).toEqual([]);
  });

  it('gün başlığı Türkçe', () => {
    expect(dayTitle('2026-12-12')).toEqual({ day: '12 Aralık 2026', weekday: 'Cumartesi' });
  });

  it('gruplu görünüm yoksa hareketler günlere ayrılır (Türkiye saati)', () => {
    const days = fallbackDays([
      { id: 'a', occurredAt: '2026-12-11T22:30:00Z', entryType: 'debit', amount: 10, balanceAfter: 10 },
      { id: 'b', occurredAt: '2026-12-12T08:00:00Z', entryType: 'credit', amount: 4, balanceAfter: 6 },
    ] as never);
    expect(days).toHaveLength(1);
    expect(days[0].date).toBe('2026-12-12');
    expect(days[0].balances).toEqual({ TRY: 6 });
    expect(days[0].blocks.map((b) => b.kind)).toEqual(['entry', 'entry']);
  });
});
