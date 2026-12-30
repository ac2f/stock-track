/** Teklifler sayfasının üst özeti: hangi dönem, hangi toplam. Seçim bu cihazda kalır. */
export const PERIODS = [
  { key: 'month', label: 'Bu ay' },
  { key: '30', label: 'Son 30 gün' },
  { key: '90', label: 'Son 90 gün' },
  { key: 'year', label: 'Bu yıl' },
  { key: 'all', label: 'Tümü' },
] as const;
export const TOTALS = [
  { key: 'won', label: 'Kazanılan' },
  { key: 'open', label: 'Bekleyen' },
  { key: 'lost', label: 'Kaybedilen' },
  { key: 'all', label: 'Hepsi' },
] as const;
export type SummaryPeriod = (typeof PERIODS)[number]['key'];
export type SummaryTotal = (typeof TOTALS)[number]['key'];
export interface SummaryChoice {
  period: SummaryPeriod;
  total: SummaryTotal;
}

const KEY = 'st_quote_summary';
const DEFAULT: SummaryChoice = { period: '90', total: 'won' };

export function parseChoice(raw: string | null): SummaryChoice {
  try {
    const v = JSON.parse(raw ?? '') as Partial<SummaryChoice>;
    return {
      period: PERIODS.find((p) => p.key === v?.period)?.key ?? DEFAULT.period,
      total: TOTALS.find((t) => t.key === v?.total)?.key ?? DEFAULT.total,
    };
  } catch {
    return DEFAULT;
  }
}

export function readChoice(): SummaryChoice {
  try {
    return parseChoice(localStorage.getItem(KEY));
  } catch {
    return DEFAULT;
  }
}

export function writeChoice(c: SummaryChoice): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    /* depolama kapalı: seçim yalnız bu açılışta geçerli */
  }
}

/** Dönemin ilk günü (Türkiye günü, YYYY-MM-DD). */
export function periodStart(period: SummaryPeriod, now = Date.now()): string {
  const day = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
  const today = day(now);
  if (period === 'month') return `${today.slice(0, 7)}-01`;
  if (period === 'year') return `${today.slice(0, 4)}-01-01`;
  if (period === 'all') return '2000-01-01';
  return day(now - Number(period) * 86_400_000);
}
