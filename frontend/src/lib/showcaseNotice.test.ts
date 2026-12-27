import { describe, expect, it } from 'vitest';
import { showcaseNotice } from './showcaseNotice';

const latest = { id: 'r2', title: 'Kutu harf', at: '2026-12-28T20:00:00.000Z' };

describe('vitrinden gelen istek bildirimi', () => {
  it('yeni istek bir kez söylenir', () => {
    expect(showcaseNotice({ count: 1, latest }, null)).toBe('Vitrinden teklif isteği: Kutu harf');
    expect(showcaseNotice({ count: 1, latest }, latest.at)).toBeNull();
  });
  it('sonra gelen istek yeniden söylenir; birden çoksa sayısı yazılır', () => {
    expect(showcaseNotice({ count: 3, latest }, '2026-12-28T10:00:00.000Z')).toBe('Vitrinden 3 yeni teklif isteği bekliyor');
  });
  it('en yenisi görülünce geride kalan eski istek yeniden söylenmez', () => {
    expect(showcaseNotice({ count: 1, latest: { ...latest, at: '2026-12-28T09:00:00.000Z' } }, latest.at)).toBeNull();
  });
  it('istek yoksa bildirim de yok', () => {
    expect(showcaseNotice({ count: 0, latest: null }, null)).toBeNull();
    expect(showcaseNotice(undefined, null)).toBeNull();
  });
});
