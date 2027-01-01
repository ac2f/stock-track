import { LEDGER_CURRENCY } from '../../../common/money/currency';
import { reportAmountSql } from '../../../common/money/rate-sql';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ShopContext } from '../../../common/shop/shop-context';
import { roundMoney } from '../../../common/utils/area.util';
import { todayIn } from '../../processing/services/recurring-date.util';
import { ComparisonPeriod, DayRange, addDays, bucketLabel, comparisonRanges, fullPeriod, rangeLabel, trendBuckets } from '../comparison-period';
import { trDayStart } from '../report-period';
import { ProfitAnalysisService, ProfitFacts } from './profit-analysis.service';

export interface PeriodFigures {
  revenue: number;
  salesRevenue: number;
  processingRevenue: number;
  materialCost: number;
  /** Maliyeti bilinmeyen satış; kâra katılmaz. */
  unknownCostRevenue: number;
  grossProfit: number;
  expenses: number;
  discounts: number;
  netProfit: number;
  payments: number;
  /** İş sayısı: bir teklif tek iştir; teklifsiz satış ve işler ayrı sayılır. */
  jobs: number;
  averageJob: number;
}

export interface ComparisonMetric {
  key: keyof PeriodFigures;
  label: string;
  kind: 'money' | 'count';
  /** Artması iyi değil (gider, maliyet, indirim). */
  lowerIsBetter: boolean;
  current: number;
  previous: number;
  diff: number;
  /** Önceki dönem 0 ya da eksiyse yüzde yazılmaz. */
  pct: number | null;
}

export interface MoverRow {
  key: string;
  name: string;
  current: number;
  previous: number;
  diff: number;
}

export interface TrendPoint extends PeriodFigures, DayRange {
  label: string;
  title: string;
}

export interface ComparisonReport {
  period: ComparisonPeriod;
  current: DayRange & { label: string };
  previous: DayRange & { label: string };
  /** Dönem sürüyor: öncekinin aynı günleriyle karşılaştırıldı. */
  partial: boolean;
  /** Tutarların birimi. */
  currency: string;
  /** Önceki / sonraki dönemin bir günü (gezinme); sonraki yoksa null. */
  prevDate: string | null;
  nextDate: string | null;
  metrics: ComparisonMetric[];
  /** Alış maliyeti bilinmeyen satış: ciroda var, kârda yok. */
  unknownCost: { current: number; previous: number };
  trend: { unit: 'week' | 'month'; points: TrendPoint[]; total: PeriodFigures };
  movers: { customers: MoverRow[]; materials: MoverRow[]; processes: MoverRow[] };
}

const METRICS: [keyof PeriodFigures, string, ComparisonMetric['kind'], boolean][] = [
  ['revenue', 'Toplam ciro', 'money', false],
  ['salesRevenue', 'Malzeme satışı', 'money', false],
  ['processingRevenue', 'İşleme', 'money', false],
  ['materialCost', 'Malzeme maliyeti', 'money', true],
  ['grossProfit', 'Brüt kâr', 'money', false],
  ['expenses', 'Gider', 'money', true],
  ['discounts', 'İndirim', 'money', true],
  ['netProfit', 'Net kâr', 'money', false],
  ['payments', 'Tahsilat', 'money', false],
  ['jobs', 'İş sayısı', 'count', false],
  ['averageJob', 'Ortalama iş tutarı', 'money', false],
];

export type ComparisonFacts = ProfitFacts & { payments: { day: string; v: number }[] };

/** Olguların bir gün aralığındaki toplamları; formüller kâr analiziyle aynıdır. */
export function figuresOf(f: ComparisonFacts, r: DayRange): PeriodFigures {
  const inside = (x: { day: string }) => x.day >= r.from && x.day <= r.to;
  const sum = <T extends { day: string }>(rows: T[], v: (x: T) => number) => rows.reduce((s, x) => (inside(x) ? s + v(x) : s), 0);
  const sales = sum(f.sales, (x) => x.revenue);
  const processing = sum(f.jobs, (x) => x.revenue);
  const unknown = sum(f.sales, (x) => (x.cost == null ? x.revenue : 0));
  const cost = sum(f.sales, (x) => x.cost ?? 0);
  const expenses = sum(f.expenses, (x) => x.v);
  const discounts = sum(f.discounts, (x) => x.v);
  const jobs = new Set([...f.sales, ...f.jobs].filter(inside).map((x) => x.job)).size;
  const revenue = sales + processing;
  const gross = revenue - unknown - cost;
  return {
    revenue: roundMoney(revenue),
    salesRevenue: roundMoney(sales),
    processingRevenue: roundMoney(processing),
    materialCost: roundMoney(cost),
    unknownCostRevenue: roundMoney(unknown),
    grossProfit: roundMoney(gross),
    expenses: roundMoney(expenses),
    discounts: roundMoney(discounts),
    netProfit: roundMoney(gross - expenses - discounts),
    payments: roundMoney(sum(f.payments, (x) => x.v)),
    jobs,
    averageJob: jobs ? roundMoney(revenue / jobs) : 0,
  };
}

/** Cirosu en çok değişen kayıtlar (artan ve azalan karışık, farkın büyüklüğüne göre). */
export function moversOf(
  rows: { day: string; key: string; name: string; revenue: number }[],
  current: DayRange,
  previous: DayRange,
  limit = 6,
): MoverRow[] {
  const map = new Map<string, MoverRow>();
  for (const r of rows) {
    const now = r.day >= current.from && r.day <= current.to;
    if (!now && !(r.day >= previous.from && r.day <= previous.to)) continue;
    const m = map.get(r.key) ?? { key: r.key, name: r.name, current: 0, previous: 0, diff: 0 };
    if (now) m.current += r.revenue;
    else m.previous += r.revenue;
    map.set(r.key, m);
  }
  return [...map.values()]
    .map((m) => ({ ...m, current: roundMoney(m.current), previous: roundMoney(m.previous), diff: roundMoney(m.current - m.previous) }))
    .filter((m) => m.diff !== 0)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff) || a.name.localeCompare(b.name, 'tr'))
    .slice(0, limit);
}

export function comparisonMetrics(current: PeriodFigures, previous: PeriodFigures): ComparisonMetric[] {
  return METRICS.map(([key, label, kind, lowerIsBetter]) => {
    const a = current[key];
    const b = previous[key];
    return { key, label, kind, lowerIsBetter, current: a, previous: b, diff: roundMoney(a - b), pct: b > 0 ? Math.round(((a - b) / b) * 1000) / 10 : null };
  });
}

/** Karşılaştırmalı rapor: hafta/ay/yıl ya da seçilen aralık, bir önceki dönemle; yanında son 12 hafta/ay. */
@Injectable()
export class ComparisonService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly profit: ProfitAnalysisService,
  ) {}

  async compare(period: ComparisonPeriod, opts: { date?: string; from?: string; to?: string } = {}, currency = LEDGER_CURRENCY): Promise<ComparisonReport> {
    const today = todayIn('Europe/Istanbul');
    const day = (v?: string) => v?.slice(0, 10);
    const { current, previous, partial } = comparisonRanges(period, today, { date: day(opts.date), from: day(opts.from), to: day(opts.to) });
    const { unit, buckets } = trendBuckets(period, current, today);
    const all = [current, previous, ...buckets];
    const facts = await this.load({
      from: all.reduce((m, r) => (r.from < m ? r.from : m), current.from),
      to: all.reduce((m, r) => (r.to > m ? r.to : m), current.to),
    }, currency);
    const points = buckets.map((b) => ({ ...b, label: bucketLabel(unit, b), title: rangeLabel(b), ...figuresOf(facts, b) }));
    const next = period === 'custom' ? null : addDays(fullPeriod(period, current.from).to, 1);
    const customers = [...facts.sales, ...facts.jobs].map((x) => ({ day: x.day, key: x.cid ?? '-', name: x.cname ?? 'Müşterisiz', revenue: x.revenue }));
    const named = (rows: { day: string; name: string; revenue: number }[]) => rows.map((x) => ({ day: x.day, key: x.name, name: x.name, revenue: x.revenue }));
    const now = figuresOf(facts, current);
    const before = figuresOf(facts, previous);
    return {
      currency,
      period,
      current: { ...current, label: rangeLabel(current) },
      previous: { ...previous, label: rangeLabel(previous) },
      partial,
      prevDate: period === 'custom' ? null : previous.from,
      nextDate: next && next <= today ? next : null,
      metrics: comparisonMetrics(now, before),
      unknownCost: { current: now.unknownCostRevenue, previous: before.unknownCostRevenue },
      trend: { unit, points, total: figuresOf(facts, { from: buckets[0].from, to: buckets[buckets.length - 1].to }) },
      movers: {
        customers: moversOf(customers, current, previous),
        materials: moversOf(named(facts.sales), current, previous),
        processes: moversOf(named(facts.jobs), current, previous),
      },
    };
  }

  private async load(r: DayRange, currency: string): Promise<ComparisonFacts> {
    const start = trDayStart(r.from);
    const end = trDayStart(addDays(r.to, 1));
    const shopId = ShopContext.requireShopId();
    const paid = reportAmountSql(currency, { currency: 'currency', amount: 'amount', base: 'base_amount', at: 'payment_date' }, shopId);
    const [facts, payments] = await Promise.all([
      this.profit.facts(start, end, currency),
      this.ds.query(
        `SELECT to_char(payment_date AT TIME ZONE 'Europe/Istanbul', 'YYYY-MM-DD') AS day, SUM(${paid}) AS v
           FROM payments
          WHERE shop_id = $1 AND deleted_at IS NULL AND direction = 'incoming' AND payment_date >= $2 AND payment_date < $3
          GROUP BY 1`,
        [shopId, start, end],
      ) as Promise<{ day: string; v: string }[]>,
    ]);
    return { ...facts, payments: payments.map((p) => ({ day: p.day, v: Number(p.v) || 0 })) };
  }
}
