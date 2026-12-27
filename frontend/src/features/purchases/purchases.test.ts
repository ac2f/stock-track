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

  it('sipariş metni kesilmiş kalanın değil tam tabakanın ebadını yazar', () => {
    const sheet = (name: string, heightMm: number) =>
      ({ name, plate: { measurementType: 'area', name, widthMm: 2050, heightMm }, sku: null, suggestedQty: 5, sheetWidthMm: 2050, sheetHeightMm: 3050 }) as never;
    const cast = { ...(sheet('Levha', 0) as object), plate: { measurementType: 'area', name: 'Levha', variant: 'Döküm' } } as never;
    expect(orderText({ supplier: null, estimatedTotal: 0, lines: [cast] })).toContain('• Levha · Döküm · 2050×3050 mm');
    const t = orderText({ supplier: null, estimatedTotal: 0, lines: [sheet('Levha', 1200), sheet('Kapak', 0), sheet('Levha 2050x3050', 900)] });
    expect(t).toContain('• Levha · 2050×3050 mm — 5 adet');
    expect(t).toContain('• Kapak · 2050×3050 mm — 5 adet');
    expect(t).toContain('• Levha 2050x3050 — 5 adet');
  });

  it('en/boy yalnız standart ebadı bilinmeyen tabakada sorulur', () => {
    const p = (x: object) => ({ measurementType: 'area', ...x }) as Plate;
    expect(needsSheetSize(p({}))).toBe(true);
    expect(needsSheetSize(p({ sizeId: 's' }))).toBe(false);
    expect(needsSheetSize(p({ template: { defaultSize: { widthMm: 1, heightMm: 1 } } }))).toBe(false);
    expect(needsSheetSize({ measurementType: 'length' } as Plate)).toBe(false);
  });
});
