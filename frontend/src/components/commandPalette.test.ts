import { describe, expect, it } from 'vitest';
import { resultsMatch } from './CommandPalette';

describe('hızlı arama', () => {
  it('yeni yazılan metnin sonucu gelmeden önceki aramanın sonucu açılamaz', () => {
    expect(resultsMatch('ayşe', 'ahmet')).toBe(false);
    expect(resultsMatch('ayşe ', 'ayşe')).toBe(true);
    expect(resultsMatch('a', 'a')).toBe(false);
  });
});
