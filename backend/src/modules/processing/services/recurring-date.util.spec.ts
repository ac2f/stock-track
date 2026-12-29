import { addPeriod, nextAfter, todayIn } from './recurring-date.util';

describe('tekrarlayan iş tarihleri', () => {
  it('ay sonu taşmaz', () => {
    expect(addPeriod('2026-01-31', 'month', 1)).toBe('2026-02-28');
    expect(addPeriod('2028-01-31', 'month', 1)).toBe('2028-02-29');
    expect(addPeriod('2026-11-15', 'month', 2)).toBe('2027-01-15');
  });
  it("ayın 31'i: kısa aydan sonra yeniden 31", () => {
    let d = '2026-01-31';
    const seen = [1, 2, 3, 4].map(() => (d = addPeriod(d, 'month', 1, 31)));
    expect(seen).toEqual(['2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
    expect(nextAfter('2026-02-28', '2026-04-10', 'month', 1, 30)).toBe('2026-04-30');
  });
  it('hafta', () => {
    expect(addPeriod('2026-12-28', 'week', 1)).toBe('2027-01-04');
    expect(addPeriod('2026-12-01', 'week', 2)).toBe('2026-12-15');
  });
  it('gecikmiş dönemler atlanır', () => {
    expect(nextAfter('2026-09-10', '2026-12-16', 'month', 1)).toBe('2027-01-10');
    expect(nextAfter('2026-12-16', '2026-12-16', 'week', 1)).toBe('2026-12-23');
  });
  it('İstanbul günü', () => {
    expect(todayIn('Europe/Istanbul', new Date('2026-12-16T22:30:00Z'))).toBe('2026-12-17');
  });
});
