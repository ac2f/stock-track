import { filterFrom, filterTo } from './tr-day.util';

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
