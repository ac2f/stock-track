import { describe, expect, it } from 'vitest';
import { compactMoney, niceTicks, spreadLabels } from './chartScale';

describe('grafik ekseni', () => {
  it('çizgiler yuvarlaktır, sıfırı ve bütün değerleri kapsar', () => {
    expect(niceTicks([1200, 8700])).toEqual([0, 2500, 5000, 7500, 10000]);
    const t = niceTicks([-3000, 9000]);
    expect(t).toContain(0);
    expect(t[0]).toBeLessThanOrEqual(-3000);
    expect(t[t.length - 1]).toBeGreaterThanOrEqual(9000);
    expect(niceTicks([])).toEqual([0, 1]);
    expect(niceTicks([0, 0])).toEqual([0, 1]);
  });
  it('kısa tutar', () => {
    expect([950, 12500, -3000, 2_400_000].map(compactMoney)).toEqual(['950', '12,5 B', '-3 B', '2,4 Mn']);
  });
  it('uç etiketleri ayrılır, sınırda kalır', () => {
    expect(spreadLabels([50, 52, 10], 14, 0, 100)).toEqual([50, 64, 10]);
    expect(spreadLabels([98, 99], 14, 0, 100)).toEqual([86, 100]);
  });
});
