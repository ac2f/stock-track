import { describe, expect, it } from 'vitest';
import { easeOutCubic, flipDelta, slideDirection, translateOf, tween } from './motion';

describe('motion yardımcıları', () => {
  it('sayaç ara değeri uçlarda tam değeri verir', () => {
    expect(tween(100, 200, 0)).toBe(100);
    expect(tween(100, 200, 1)).toBe(200);
    expect(tween(100, 200, 0.5)).toBeGreaterThan(150); // yavaşlayarak: yarıda yarıdan fazla yol
    expect(easeOutCubic(2)).toBe(1);
    expect(easeOutCubic(-1)).toBe(0);
  });

  it('kayma yönü sekme sırasına göre', () => {
    expect(slideDirection(null, 2)).toBe(0);
    expect(slideDirection(1, 1)).toBe(0);
    expect(slideDirection(0, 3)).toBe(1);
    expect(slideDirection(3, 0)).toBe(-1);
    expect(slideDirection(-1, 2)).toBe(0);
  });

  it('FLIP farkı ve küçük farkları yok sayma', () => {
    expect(flipDelta({ x: 0, y: 100 }, { x: 0, y: 40 })).toEqual({
      dx: 0,
      dy: 60,
    });
    expect(flipDelta({ x: 0.4, y: 10 }, { x: 0, y: 10.5 })).toBeNull();
  });

  it('transform matrisinden kayma payı', () => {
    expect(translateOf('none')).toEqual({ x: 0, y: 0 });
    expect(translateOf('matrix(1, 0, 0, 1, 12, -30)')).toEqual({
      x: 12,
      y: -30,
    });
    expect(translateOf('matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,5,7,0,1)')).toEqual({
      x: 5,
      y: 7,
    });
  });
});
