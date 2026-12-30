import { describe, expect, it } from 'vitest';
import { parseChoice, periodStart } from './quoteSummary';

describe('teklif özeti seçimi', () => {
  it('kayıtlı seçim okunur, bozuksa varsayılan döner', () => {
    expect(parseChoice('{"period":"month","total":"open"}')).toEqual({ period: 'month', total: 'open' });
    expect(parseChoice('{"period":"x","total":"all"}')).toEqual({ period: '90', total: 'all' });
    expect(parseChoice(null)).toEqual({ period: '90', total: 'won' });
    expect(parseChoice('null')).toEqual({ period: '90', total: 'won' });
  });
  it('dönem başı Türkiye gününe göredir', () => {
    const now = Date.parse('2026-12-31T22:30:00Z'); // TR: 1 Ocak 2027 01:30
    expect(periodStart('month', now)).toBe('2027-01-01');
    expect(periodStart('year', now)).toBe('2027-01-01');
    expect(periodStart('30', now)).toBe('2026-12-02');
  });
});
