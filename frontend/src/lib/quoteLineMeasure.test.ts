import { describe, expect, it } from 'vitest';
import { perUnitText, quoteLineMeasureText } from './quoteLineMeasure';

describe('müşterinin gördüğü teklif ölçüsü', () => {
  it('metre, m² ve saat kendi birimiyle yazılır', () => {
    const roll = { quantity: 12, measure: { unit: 'length', value: 12 } };
    expect(quoteLineMeasureText(roll)).toBe('12 m');
    expect(perUnitText(roll)).toBe(' / m');
    expect(quoteLineMeasureText({ quantity: 2, widthMm: 1500, heightMm: 1200, measure: { unit: 'area', value: 3.6 } })).toBe('1.500×1.200 mm · 2 adet · 3,6 m²');
    expect(quoteLineMeasureText({ quantity: 1, measure: { unit: 'time', value: 1.5 } })).toBe('1,5 saat');
    expect(quoteLineMeasureText({ quantity: 1, widthMm: 100, heightMm: 100, measure: { unit: 'area', value: 0.5, minimum: true } })).toContain('0,5 m² (asgari)');
  });
  it('ölçü gelmezse adet yazar', () => {
    expect(quoteLineMeasureText({ quantity: 3 })).toBe('3 adet');
    expect(perUnitText({ quantity: 3 })).toBe('');
  });
});
