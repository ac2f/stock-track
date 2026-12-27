import { describe, expect, it } from 'vitest';
import type { Plate } from '../../types';
import { needsSheetSize, stockQtyUnit } from '../../lib/plateLabel';
import { orderText } from './ReorderPanel';

const line = (measurementType: string) =>
  ({ plateId: 'p', name: 'Malzeme', plate: { measurementType, name: 'Malzeme' }, sku: null, suggestedQty: 24 }) as never;

describe('satın alma', () => {
  it('sipariş metni malzemenin birimini yazar (metre alınan şerit "adet" değildir)', () => {
    const t = orderText({ supplier: null, estimatedTotal: 0, lines: [line('length'), line('weight'), line('piece')] });
    expect(t).toMatch(/24 m\n/);
    expect(t).toMatch(/24 kg\n/);
    expect(t).toMatch(/24 adet\n/);
    expect(stockQtyUnit('area')).toBe('adet');
  });

  it('en/boy yalnız standart ebadı bilinmeyen tabakada sorulur', () => {
    const p = (x: object) => ({ measurementType: 'area', ...x }) as Plate;
    expect(needsSheetSize(p({}))).toBe(true);
    expect(needsSheetSize(p({ sizeId: 's' }))).toBe(false);
    expect(needsSheetSize(p({ template: { defaultSize: { widthMm: 1, heightMm: 1 } } }))).toBe(false);
    expect(needsSheetSize({ measurementType: 'length' } as Plate)).toBe(false);
  });
});
