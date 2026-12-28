import type { MachineLoad, MinutesSource } from '../api/processing.api';
import type { ProcessingJob } from '../types';
import { formatNumber } from './format';
import { daysToPromised } from './promised';

export type JobLoad = MachineLoad['jobs'][number];

/** "45 dk", "2 saat", "2,5 saat". */
export function minutesText(min: number): string {
  return min < 60 ? `${formatNumber(Math.max(1, Math.round(min)), 0)} dk` : `${formatNumber(Math.round((min / 60) * 10) / 10, 1)} saat`;
}

/** Cümle içinde gün: "bugün", "yarın", bir hafta içindeyse "perşembe", sonrası "12.01". */
export function dayWord(day: string, today: string): string {
  const n = daysToPromised(day, today) ?? 0;
  if (n === 0) return 'bugün';
  if (n === 1) return 'yarın';
  if (n > 1 && n < 7) return new Date(`${day}T00:00:00Z`).toLocaleDateString('tr-TR', { weekday: 'long', timeZone: 'UTC' }).toLocaleLowerCase('tr-TR');
  const [y, m, d] = day.split('-');
  return `${d}.${m}${y === today.slice(0, 4) ? '' : `.${y}`}`;
}

/** Makine adının altındaki yazı: "11 saat iş var, perşembe biter · 3 işin süresi yok". */
export function loadText(load: MachineLoad, today: string): string {
  const parts: string[] = [];
  if (load.finishDay) parts.push(`${minutesText(load.minutes)} iş var, ${dayWord(load.finishDay, today)} biter`);
  if (load.unknownJobs) parts.push(`${load.unknownJobs} işin süresi yok`);
  return parts.join(' · ');
}

/** Sıraya göre söz verilen günden sonra bitecek iş (günü geçmişse zaten "gecikti" yazar). */
export function mayMiss(job: Pick<ProcessingJob, 'promisedDate'>, load: JobLoad | undefined, today: string): boolean {
  const n = daysToPromised(job.promisedDate, today);
  return n !== null && n >= 0 && !!load && load.finishDay > job.promisedDate!.slice(0, 10);
}

export const SOURCE_TEXT: Record<MinutesSource, string> = {
  manual: 'siz yazdınız',
  iyicam: 'iyiCAM kesim raporundan',
  billed: 'ücretlendirilen süre',
  area: 'makinenin m² başına dakikasından',
};

interface WorkItem {
  lineKind?: string;
  machineId?: string | null;
  billingUnit?: string | null;
  quantity?: number | string | null;
  widthMm?: number | string | null;
  heightMm?: number | string | null;
  durationMinutes?: number | string | null;
}

/** Teklifin işe dönecek kalemleri, makine başına dakika (günlük saati yazılmış makineler). `unknown`: süresi bulunamayan kalem. */
export function quoteWork(
  items: WorkItem[],
  machineId: string | null,
  perLine: boolean,
  machines: { id: string; dailyHours?: number | string | null; minutesPerM2?: number | string | null }[],
): { work: string; unknown: number } {
  const total = new Map<string, number>();
  let unknown = 0;
  for (const it of items) {
    if (it.lineKind !== 'processing' && it.lineKind !== 'service') continue;
    const id = (perLine && it.machineId) || machineId;
    const m = machines.find((x) => x.id === id);
    if (!m || !Number(m.dailyHours)) continue;
    let min = 0;
    if (it.lineKind === 'processing') {
      const area = (Number(it.widthMm || 0) * Number(it.heightMm || 0) * Number(it.quantity || 0)) / 1e6;
      min = it.billingUnit === 'time' ? Number(it.durationMinutes) || 0 : area * (Number(m.minutesPerM2) || 0);
    }
    if (!min) unknown++;
    total.set(m.id, (total.get(m.id) ?? 0) + min);
  }
  return { work: [...total].map(([id, min]) => `${id}:${Math.min(999_999, Math.round(min * 10) / 10)}`).join(','), unknown };
}
