import { describe, expect, it } from 'vitest';
import { LIMIT_LABELS, usageText } from './licensing.api';

describe('limit gösterimi', () => {
  it('kullanım/limit biçimi: "1/2", sınırsızda "1/∞"', () => {
    expect(usageText(1, 2)).toBe('1/2');
    expect(usageText(0, 0)).toBe('0/0');
    expect(usageText(3, null)).toBe('3/∞');
  });

  it('üç limit türünün Türkçe adı var', () => {
    expect(LIMIT_LABELS).toEqual({ branches: 'Şube', employees: 'Çalışan', devices: 'Cihaz' });
  });
});
