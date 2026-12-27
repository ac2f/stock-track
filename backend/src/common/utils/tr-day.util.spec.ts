import { filterFrom, filterTo, validityPassed, trDay } from './tr-day.util';

describe('liste süzgeci gün sınırları (Türkiye günü)', () => {
  it('yalnız gün verilince günün tamamını kapsar', () => {
    expect(filterFrom('2026-12-27').toISOString()).toBe('2026-12-26T21:00:00.000Z');
    expect(filterTo('2026-12-27').toISOString()).toBe('2026-12-27T20:59:59.999Z');
  });

  it('saat verilmişse o ana dokunmaz', () => {
    expect(filterTo('2026-12-27T10:00:00.000Z').toISOString()).toBe('2026-12-27T10:00:00.000Z');
    expect(filterFrom('2026-12-27T10:00:00.000Z').toISOString()).toBe('2026-12-27T10:00:00.000Z');
  });
});

describe('geçerlilik günü', () => {
  const at = (s: string) => new Date(s).getTime();
  it('son gün dahildir (Türkiye günü)', () => {
    expect(validityPassed('2026-12-27', at('2026-12-27T09:00:00+03:00'))).toBe(false);
    expect(validityPassed('2026-12-27', at('2026-12-27T23:59:00+03:00'))).toBe(false);
    expect(validityPassed('2026-12-27', at('2026-12-28T00:01:00+03:00'))).toBe(true);
    expect(validityPassed(null)).toBe(false);
  });
});

describe('trDay', () => {
  it('UTC sunucuda gece 00:00-03:00 arası Türkiye gününü verir', () => {
    expect(trDay(new Date('2026-12-31T20:59:59Z'))).toBe('2026-12-31');
    expect(trDay(new Date('2026-12-31T22:00:00Z'))).toBe('2027-01-01');
  });

  it('yalnız gün verilen tarih aynı gün kalır', () => {
    expect(trDay('2026-12-31')).toBe('2026-12-31');
    expect(trDay(new Date('2027-01-01'))).toBe('2027-01-01');
  });
});
