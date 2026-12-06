import { addMonths, buildSchedule } from './installment-schedule';

describe('Taksit planı', () => {
  it('toplam kuruşu kuruşuna tutar; fark ilk taksitlere birer kuruş dağılır', () => {
    const s = buildSchedule(100, 3, '2026-01-15');
    expect(s.map((r) => r.amount)).toEqual([33.34, 33.33, 33.33]);
    expect(s.reduce((a, r) => Math.round(a * 100 + r.amount * 100) / 100, 0)).toBe(100);
  });

  it('her tutar ve adette toplam korunur, taksitler en çok 1 kuruş farklıdır', () => {
    for (const total of [0.07, 1, 99.99, 1234.56, 100000.01]) {
      for (const n of [2, 3, 7, 12, 60]) {
        const rows = buildSchedule(total, n, '2026-01-01');
        const sum = rows.reduce((a, r) => a + Math.round(r.amount * 100), 0);
        expect(sum).toBe(Math.round(total * 100));
        const amounts = rows.map((r) => Math.round(r.amount * 100));
        expect(Math.max(...amounts) - Math.min(...amounts)).toBeLessThanOrEqual(1);
      }
    }
  });

  it('ay sonu vadeleri ayın son gününe iner', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
  });

  it('vadeler arayla ilerler (iki aylık)', () => {
    expect(buildSchedule(300, 3, '2026-01-10', 2).map((r) => r.dueDate)).toEqual([
      '2026-01-10',
      '2026-03-10',
      '2026-05-10',
    ]);
  });

  it('geçersiz girdide boş plan', () => {
    expect(buildSchedule(0, 3, '2026-01-01')).toEqual([]);
    expect(buildSchedule(10, 0, '2026-01-01')).toEqual([]);
  });
});
