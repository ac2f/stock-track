import { describe, expect, it } from 'vitest';
import { indexAfterInsert, indexAfterRemove, indexAfterReorder } from './lineIndex';

describe('açık panelin kalemi', () => {
  it('üstteki kalem silinince panel kendi kaleminde kalır', () => {
    expect(indexAfterRemove(2, 0)).toBe(1);
    expect(indexAfterRemove(0, 2)).toBe(0);
    expect(indexAfterRemove(1, 1)).toBeNull();
    expect(indexAfterRemove(null, 1)).toBeNull();
  });
  it('geri alınan ve sürüklenen kalemi izler', () => {
    expect(indexAfterInsert(1, 0)).toBe(2);
    expect(indexAfterInsert(0, 1)).toBe(0);
    expect(indexAfterInsert(null, 0)).toBeNull();
    expect(indexAfterReorder(0, ['2', '0', '1'])).toBe(1);
    expect(indexAfterReorder(null, ['1', '0'])).toBeNull();
  });
});
