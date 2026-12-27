import { reportPeriod } from './report-period';

describe('reportPeriod', () => {
  const now = new Date('2026-12-27T10:00:00Z');

  it('dönem seçilmediyse içinde bulunulan ay', () => {
    expect(reportPeriod(undefined, undefined, now)).toEqual({ start: new Date('2026-11-30T21:00:00Z'), end: undefined });
  });

  it('yalnız bitiş seçildiyse başlangıç sınırsızdır: geçmiş bir bitişte rapor boş çıkmaz', () => {
    const p = reportPeriod(undefined, '2026-11-30', now);
    expect(p.end).toEqual(new Date('2026-11-30T21:00:00Z'));
    expect(p.start.getTime()).toBe(0);
  });

  it('yalnız başlangıç ve iki uç', () => {
    expect(reportPeriod('2026-11-01', undefined, now)).toEqual({ start: new Date('2026-10-31T21:00:00Z'), end: undefined });
    expect(reportPeriod('2026-11-01', '2026-11-30', now).start).toEqual(new Date('2026-10-31T21:00:00Z'));
  });
});
