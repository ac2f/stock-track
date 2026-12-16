import { saleMeasure } from './profit-analysis.service';

describe('kâr analizi ölçü', () => {
  it('tabakada m² × adet, diğerlerinde miktar', () => {
    expect(saleMeasure('area', 2, 1000, 500)).toBeCloseTo(1);
    expect(saleMeasure('area', 1, null, null)).toBe(0);
    expect(saleMeasure('length', 3.5, null, null)).toBe(3.5);
    expect(saleMeasure('piece', 4, 10, 10)).toBe(4);
  });
});
