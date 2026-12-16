import { fitsSheet, rankOffcuts, suggestQty } from './plate-suggest.service';

describe('plate-suggest helpers', () => {
  it('fitsSheet: döndürerek de sığar', () => {
    expect(fitsSheet(1000, 500, 900, 400)).toBe(true);
    expect(fitsSheet(500, 1000, 900, 400)).toBe(true);
    expect(fitsSheet(800, 500, 900, 400)).toBe(false);
    expect(fitsSheet(0, 500, 10, 10)).toBe(false);
  });

  it('rankOffcuts: sığmayanı eler, az fireyi öne alır', () => {
    const r = rankOffcuts(
      [
        { id: 'a', widthMm: 2000, heightMm: 1000 },
        { id: 'b', widthMm: 600, heightMm: 500 },
        { id: 'c', widthMm: 300, heightMm: 300 },
      ],
      500,
      500,
    );
    expect(r.map((x) => x.id)).toEqual(['b', 'a']);
    expect(r[0].wasteRatio).toBeCloseTo(1 - 250000 / 300000);
  });

  it('suggestQty: seviyenin iki katına tamamlar', () => {
    expect(suggestQty(2, 5)).toBe(8);
    expect(suggestQty(-3, 5)).toBe(10);
    expect(suggestQty(0, 0)).toBe(1);
    expect(suggestQty(1, 1)).toBe(1);
  });
});
