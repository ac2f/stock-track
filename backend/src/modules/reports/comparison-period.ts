import { addPeriod } from '../processing/services/recurring-date.util';

export const COMPARISON_PERIODS = ['week', 'month', 'year', 'custom'] as const;
export type ComparisonPeriod = (typeof COMPARISON_PERIODS)[number];

/** Gün aralığı (YYYY-MM-DD, ikisi de dahil). */
export interface DayRange {
  from: string;
  to: string;
}

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);

export const addDays = (day: string, n: number) => new Date(utc(day) + n * 86_400_000).toISOString().slice(0, 10);
export const dayCount = (r: DayRange) => Math.round((utc(r.to) - utc(r.from)) / 86_400_000) + 1;
const min = (a: string, b: string) => (a < b ? a : b);

/** Günün içinde bulunduğu hafta (pazartesi başlar), ay ya da yılın tamamı. */
export function fullPeriod(unit: 'week' | 'month' | 'year', day: string): DayRange {
  if (unit === 'week') {
    const from = addDays(day, -((new Date(utc(day)).getUTCDay() + 6) % 7));
    return { from, to: addDays(from, 6) };
  }
  if (unit === 'year') return { from: `${day.slice(0, 4)}-01-01`, to: `${day.slice(0, 4)}-12-31` };
  const from = `${day.slice(0, 8)}01`;
  return { from, to: addDays(addPeriod(from, 'month', 1), -1) };
}

/**
 * Seçilen dönem ve karşılaştırılacağı dönem. Süren dönem bugüne kadar sayılır ve öncekinin aynı günleriyle
 * karşılaştırılır (30 Aralık → 1–30 Kasım); elle seçilen aralık kendinden önceki aynı uzunluktaki aralıkla.
 */
export function comparisonRanges(
  period: ComparisonPeriod,
  today: string,
  opts: { date?: string; from?: string; to?: string } = {},
): { current: DayRange; previous: DayRange; partial: boolean } {
  if (period === 'custom') {
    const a = opts.from ?? opts.to ?? today;
    const b = opts.to ?? today;
    const current = a <= b ? { from: a, to: b } : { from: b, to: a };
    const n = dayCount(current);
    return { current, previous: { from: addDays(current.from, -n), to: addDays(current.from, -1) }, partial: false };
  }
  const full = fullPeriod(period, min(opts.date ?? today, today));
  const before = fullPeriod(period, addDays(full.from, -1));
  const partial = full.to > today;
  if (!partial) return { current: full, previous: before, partial };
  const current = { from: full.from, to: today };
  // Yılda gün sayısı değil takvim günü eşlenir: artık yılda bir gün kaymasın.
  const same = period === 'year' ? lastDaySafe(`${before.from.slice(0, 4)}${today.slice(4)}`) : addDays(before.from, dayCount(current) - 1);
  return { current, previous: { from: before.from, to: min(same, before.to) }, partial };
}

/** 29 Şubat olmayan yılda 28 Şubat. */
function lastDaySafe(day: string): string {
  return Number.isNaN(utc(day)) || new Date(utc(day)).toISOString().slice(0, 10) !== day ? `${day.slice(0, 8)}28` : day;
}

/** Grafik ve tablo dilimleri: haftada son 12 hafta, ayda son 12 ay, yılda o yılın 12 ayı, aralıkta aralığın ayları (en çok 12). */
export function trendBuckets(period: ComparisonPeriod, current: DayRange, today: string): { unit: 'week' | 'month'; buckets: DayRange[] } {
  const unit = period === 'week' ? 'week' : 'month';
  const last = fullPeriod(unit, period === 'year' ? fullPeriod('year', current.from).to : current.to);
  const buckets: DayRange[] = [last];
  while (buckets.length < 12) {
    const prev = fullPeriod(unit, addDays(buckets[0].from, -1));
    if (period === 'custom' && prev.to < current.from) break;
    buckets.unshift(prev);
  }
  return { unit, buckets: buckets.filter((b) => b.from <= today).map((b) => ({ from: b.from, to: min(b.to, today) })) };
}

const dm = (day: string) => `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;

/** "Kasım 2026", "2026", "21–27 Aralık 2026", "30 Kasım – 6 Aralık 2026". */
export function rangeLabel(r: DayRange): string {
  const year = r.from.slice(0, 4);
  if (r.from === `${year}-01-01` && r.to === `${year}-12-31`) return year;
  const month = fullPeriod('month', r.from);
  if (r.from === month.from && r.to === month.to) return `${MONTHS[Number(r.from.slice(5, 7)) - 1]} ${year}`;
  if (r.from === r.to) return `${dm(r.to)} ${year}`;
  if (r.from.slice(0, 7) === r.to.slice(0, 7)) return `${Number(r.from.slice(8))}–${dm(r.to)} ${year}`;
  return `${dm(r.from)}${year === r.to.slice(0, 4) ? '' : ` ${year}`} – ${dm(r.to)} ${r.to.slice(0, 4)}`;
}

/** Dilimin kısa adı: hafta "21 Ara", ay "Kas 26". */
export function bucketLabel(unit: 'week' | 'month', r: DayRange): string {
  const m = MONTHS[Number(r.from.slice(5, 7)) - 1].slice(0, 3);
  return unit === 'week' ? `${Number(r.from.slice(8))} ${m}` : `${m} ${r.from.slice(2, 4)}`;
}
