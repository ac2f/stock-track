import { describe, expect, it } from 'vitest';
import { matchesPromised, promisedCounts, promisedLabel } from './promised';

const T = '2026-12-31';
describe('söz verilen gün', () => {
  it('güne göre yazı', () => {
    expect(promisedLabel('2026-12-29', T)).toEqual({ tone: 'late', text: '2 gün gecikti' });
    expect(promisedLabel('2026-12-31', T)).toEqual({ tone: 'today', text: 'Bugün' });
    expect(promisedLabel('2027-01-01', T)).toEqual({ tone: 'tomorrow', text: 'Yarın' });
    expect(promisedLabel('2027-01-05', T)).toEqual({ tone: 'later', text: '05.01.2027' });
    expect(promisedLabel('2026-12-31', '2026-12-20')).toEqual({ tone: 'later', text: '31.12' });
  });

  it('gün yazılmamış iş uyarı vermez, süzgece girmez', () => {
    expect(promisedLabel(null, T)).toBeNull();
    expect(matchesPromised({ promisedDate: null }, 'late', T)).toBe(false);
    expect(matchesPromised({ promisedDate: null }, '', T)).toBe(true);
  });

  it('geciken ve bugünkü sayılar süzgeçle aynı işleri sayar', () => {
    const jobs = ['2026-12-01', '2026-12-30', '2026-12-31', '2027-01-01', null].map((promisedDate) => ({ promisedDate }));
    expect(promisedCounts(jobs, T)).toEqual({ late: 2, today: 1 });
    expect(jobs.filter((j) => matchesPromised(j, 'late', T))).toHaveLength(2);
    expect(jobs.filter((j) => matchesPromised(j, 'today', T))).toHaveLength(1);
  });
});
