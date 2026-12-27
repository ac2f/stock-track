import type { ProcessingJob } from '../types';

export type PromisedTone = 'late' | 'today' | 'tomorrow' | 'later';
/** Kuyruktaki gün süzgeci (adres çubuğunda `gun`). */
export type PromisedFilter = '' | 'late' | 'today';

const dayNo = (iso: string): number => Math.round(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / 86_400_000);

/** Söz verilen güne kalan gün (eksi: gecikti); gün yoksa ya da okunamıyorsa null. */
export function daysToPromised(promised: string | null | undefined, today: string): number | null {
  if (!promised) return null;
  const n = dayNo(promised) - dayNo(today);
  return Number.isFinite(n) ? n : null;
}

/** Kuyrukta işin yanında yazan söz: "2 gün gecikti", "Bugün", "Yarın" ya da gün. */
export function promisedLabel(promised: string | null | undefined, today: string): { tone: PromisedTone; text: string } | null {
  const n = daysToPromised(promised, today);
  if (n === null) return null;
  if (n < 0) return { tone: 'late', text: `${-n} gün gecikti` };
  if (n === 0) return { tone: 'today', text: 'Bugün' };
  if (n === 1) return { tone: 'tomorrow', text: 'Yarın' };
  const [y, m, d] = promised!.slice(0, 10).split('-');
  return { tone: 'later', text: `${d}.${m}${y === today.slice(0, 4) ? '' : `.${y}`}` };
}

export function promisedCounts(jobs: Pick<ProcessingJob, 'promisedDate'>[], today: string): { late: number; today: number } {
  const out = { late: 0, today: 0 };
  for (const j of jobs) {
    const n = daysToPromised(j.promisedDate, today);
    if (n === null) continue;
    if (n < 0) out.late++;
    else if (n === 0) out.today++;
  }
  return out;
}

export function matchesPromised(job: Pick<ProcessingJob, 'promisedDate'>, filter: PromisedFilter, today: string): boolean {
  if (!filter) return true;
  const n = daysToPromised(job.promisedDate, today);
  return n !== null && (filter === 'late' ? n < 0 : n === 0);
}
