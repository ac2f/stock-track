import { describe, expect, it } from 'vitest';
import { agoFrom, daysLeftText } from './ago';

describe('ne kadar önce', () => {
  const now = Date.parse('2026-12-30T12:00:00Z');
  const at = (s: number) => new Date(now - s * 1000).toISOString();
  it('yakından uzağa', () => {
    expect([at(30), at(720), at(3 * 3600), at(30 * 3600), at(5 * 86400), null].map((x) => agoFrom(x, now))).toEqual(['az önce', '12 dk önce', '3 saat önce', 'dün', '5 gün önce', 'hiç']);
    expect(agoFrom(at(90 * 86400), now)).toMatch(/2026/);
  });
  it('kalan süre', () => {
    expect([null, 12, 0, -3].map(daysLeftText)).toEqual(['süresiz', '12 gün kaldı', 'bugün bitiyor', '3 gün önce bitti']);
  });
});
