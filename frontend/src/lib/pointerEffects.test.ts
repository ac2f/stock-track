import { describe, expect, it } from 'vitest';
import { magneticOffset } from '../components/motion/pointerEffects';
import { moveId } from '../components/motion/SortableList';

describe('mıknatıs ve sürükle-bırak yardımcıları', () => {
  const rect = { left: 0, top: 0, width: 100, height: 40 };
  it('merkezde kayma yok, kenarda en çok 6px (dikeyde daha az)', () => {
    expect(magneticOffset({ x: 50, y: 20 }, rect)).toEqual({ x: 0, y: 0 });
    expect(magneticOffset({ x: 100, y: 40 }, rect)).toEqual({ x: 6, y: 3.6 });
    expect(magneticOffset({ x: -500, y: 20 }, rect)).toEqual({ x: -6, y: 0 });
  });
  it('taşınan öğe hedefin yerine geçer', () => {
    expect(moveId(['a', 'b', 'c', 'd'], 'a', 'c')).toEqual(['b', 'c', 'a', 'd']);
    expect(moveId(['a', 'b', 'c'], 'c', 'a')).toEqual(['c', 'a', 'b']);
    expect(moveId(['a', 'b'], 'a', 'x')).toEqual(['a', 'b']);
  });
});
