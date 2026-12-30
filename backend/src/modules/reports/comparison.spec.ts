import { addDays, bucketLabel, comparisonRanges, dayCount, fullPeriod, rangeLabel, trendBuckets } from './comparison-period';
import { ComparisonFacts, comparisonMetrics, figuresOf, moversOf } from './services/comparison.service';

describe('karşılaştırma dönemleri', () => {
  it('süren dönem öncekinin aynı günleriyle, biten dönem tamamıyla karşılaştırılır', () => {
    expect(comparisonRanges('month', '2026-12-12')).toEqual({
      current: { from: '2026-12-01', to: '2026-12-12' },
      previous: { from: '2026-11-01', to: '2026-11-12' },
      partial: true,
    });
    // 31 günlük ayın sonu 30 günlük aya taşmaz.
    expect(comparisonRanges('month', '2026-12-31').previous).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(comparisonRanges('month', '2026-03-30').previous).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(comparisonRanges('month', '2026-12-12', { date: '2026-11-05' })).toEqual({
      current: { from: '2026-11-01', to: '2026-11-30' },
      previous: { from: '2026-10-01', to: '2026-10-31' },
      partial: false,
    });
    // Çarşamba: pazartesiden bugüne, geçen haftanın aynı günleri.
    expect(comparisonRanges('week', '2026-12-30')).toMatchObject({
      current: { from: '2026-12-28', to: '2026-12-30' },
      previous: { from: '2026-12-21', to: '2026-12-23' },
    });
    expect(comparisonRanges('year', '2028-02-29').previous).toEqual({ from: '2027-01-01', to: '2027-02-28' });
    // Gelecek bir gün bugüne çekilir.
    expect(comparisonRanges('month', '2026-12-12', { date: '2027-05-01' }).current.from).toBe('2026-12-01');
  });

  it('elle aralık kendinden önceki aynı uzunlukla', () => {
    const r = comparisonRanges('custom', '2026-12-30', { from: '2026-12-10', to: '2026-12-16' });
    expect(r.previous).toEqual({ from: '2026-12-03', to: '2026-12-09' });
    expect(dayCount(r.previous)).toBe(dayCount(r.current));
  });

  it('dilimler bitişiktir, bugünü geçmez', () => {
    for (const p of ['week', 'month', 'year'] as const) {
      const { current } = comparisonRanges(p, '2026-12-30');
      const { buckets } = trendBuckets(p, current, '2026-12-30');
      expect(buckets).toHaveLength(12);
      expect(buckets[11].to).toBe('2026-12-30');
      for (let i = 1; i < 12; i++) expect(buckets[i].from).toBe(addDays(buckets[i - 1].to, 1));
    }
    expect(trendBuckets('year', fullPeriod('year', '2026-03-01'), '2026-03-15').buckets).toHaveLength(3);
    expect(trendBuckets('custom', { from: '2026-10-20', to: '2026-12-05' }, '2026-12-30').buckets.map((b) => b.from)).toEqual([
      '2026-10-01',
      '2026-11-01',
      '2026-12-01',
    ]);
  });

  it('adlar', () => {
    expect(rangeLabel(fullPeriod('month', '2026-11-08'))).toBe('Kasım 2026');
    expect(rangeLabel(fullPeriod('year', '2026-11-08'))).toBe('2026');
    expect(rangeLabel({ from: '2026-12-21', to: '2026-12-27' })).toBe('21–27 Aralık 2026');
    expect(rangeLabel({ from: '2026-12-28', to: '2027-01-03' })).toBe('28 Aralık 2026 – 3 Ocak 2027');
    expect(bucketLabel('month', fullPeriod('month', '2026-11-08'))).toBe('Kas 26');
  });
});

describe('karşılaştırma tutarları', () => {
  const base = { cid: 'c1', cname: 'Ada', cat: null };
  const facts: ComparisonFacts = {
    sales: [
      { ...base, day: '2026-12-01', job: 'q1', name: 'Pleksi', revenue: 1000, cost: 400 },
      { ...base, day: '2026-12-02', job: 's2', name: 'Kompozit', revenue: 200, cost: null },
      { ...base, day: '2026-11-30', job: 's3', name: 'Pleksi', revenue: 300, cost: 100 },
    ],
    jobs: [
      { ...base, day: '2026-12-01', job: 'q1', name: 'Kesim', svc: null, revenue: 500 },
      { ...base, cid: 'c2', cname: 'Bora', day: '2026-11-02', job: 'j9', name: 'Kesim', svc: null, revenue: 900 },
    ],
    expenses: [{ day: '2026-12-05', v: 150 }],
    discounts: [{ day: '2026-12-05', cid: 'c1', cname: 'Ada', v: 50 }],
    payments: [{ day: '2026-12-31', v: 700 }],
  };
  const dec = fullPeriod('month', '2026-12-01');
  const nov = fullPeriod('month', '2026-11-01');

  it('kâr analiziyle aynı formül; teklifin satışı ve işi tek iştir', () => {
    expect(figuresOf(facts, dec)).toEqual({
      revenue: 1700,
      salesRevenue: 1200,
      processingRevenue: 500,
      materialCost: 400,
      unknownCostRevenue: 200,
      grossProfit: 1100,
      expenses: 150,
      discounts: 50,
      netProfit: 900,
      payments: 700,
      jobs: 2,
      averageJob: 850,
    });
    const m = comparisonMetrics(figuresOf(facts, dec), figuresOf(facts, nov));
    expect(m[0]).toMatchObject({ key: 'revenue', current: 1700, previous: 1200, diff: 500, pct: 41.7 });
    expect(m.find((x) => x.key === 'expenses')).toMatchObject({ pct: null, lowerIsBetter: true });
  });

  it('en çok değişen önce; değişmeyen yazılmaz', () => {
    const rows = [...facts.sales, ...facts.jobs].map((x) => ({ day: x.day, key: x.cid!, name: x.cname!, revenue: x.revenue }));
    expect(moversOf(rows, dec, nov).map((m) => [m.name, m.diff])).toEqual([
      ['Ada', 1400],
      ['Bora', -900],
    ]);
    expect(moversOf([], dec, nov)).toEqual([]);
  });
});
