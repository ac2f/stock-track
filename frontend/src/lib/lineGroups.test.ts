import { describe, expect, it } from 'vitest';
import { bareMaterialName, groupLines, lineSizeParts, reorderWithin } from './lineGroups';

describe('teklif kalemlerini gruplama', () => {
  it('türe, tür içinde malzemeye toplar; ilk görünen önde kalır', () => {
    const s = groupLines([
      { kind: 'processing', key: 'a' },
      { kind: 'sale', key: 'b' },
      { kind: 'sale', key: 'a' },
      { kind: 'sale', key: 'b' },
    ]);
    expect(s.map((x) => x.kind)).toEqual(['sale', 'processing']);
    expect(s[0].groups).toEqual([
      { key: 'b', indexes: [1, 3] },
      { key: 'a', indexes: [2] },
    ]);
    expect(s[0].indexes).toEqual([1, 3, 2]);
  });
  it('grup içinde sürüklemek öteki kalemlerin yerini değiştirmez', () => {
    expect(reorderWithin(5, [3, 1])).toEqual([0, 3, 2, 1, 4]);
    expect(reorderWithin(5, [4, 0, 2])).toEqual([4, 1, 0, 3, 2]);
  });
  it('addan yalnız ebadı ayırır', () => {
    expect(bareMaterialName('PLEKSİ[XXXX] 2.80x1350.00x2000.00')).toBe('PLEKSİ[XXXX] 2.80');
    expect(bareMaterialName('Levha 150×120 mm')).toBe('Levha');
    expect(bareMaterialName('Levha (150×120 mm)')).toBe('Levha');
    expect(bareMaterialName('Pleksi 3 mm Şeffaf')).toBe('Pleksi 3 mm Şeffaf');
    expect(bareMaterialName('100×200')).toBe('100×200');
  });
  it('ölçü ve adet', () => {
    expect(lineSizeParts({ lineKind: 'sale', quantity: 2, widthMm: 900, heightMm: 500 }, 'area')).toEqual({ size: '900 × 500 mm', count: '2 adet' });
    expect(lineSizeParts({ lineKind: 'sale', quantity: 2.5 }, 'length')).toEqual({ size: '2,5 m', count: '' });
    expect(lineSizeParts({ lineKind: 'processing', quantity: 1, lengthMeters: 4 }, 'length')).toEqual({ size: '4 m', count: '1 adet' });
    expect(lineSizeParts({ lineKind: 'service', quantity: 3 }, 'length')).toEqual({ size: '', count: '3 m' });
  });
});
