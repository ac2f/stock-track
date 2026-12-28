import { MeasurementType } from '../../common/enums/measurement-type.enum';
import { trClockOf, trDayIndex } from '../../common/utils/tr-day.util';

const DAY_MS = 86_400_000;
/** Bugünün kalan payı bu saatler arasında orantılı azalır; dükkânın mesaisi ayrıca sorulmaz. */
const DAY_START = 9;
const DAY_END = 18;

const isSunday = (day: number): boolean => ((day % 7) + 7) % 7 === 3; // 0. gün (1.1.1970) perşembe
const nextWorkday = (day: number): number => (isSunday(day + 1) ? day + 2 : day + 1);
const iso = (day: number): string => new Date(day * DAY_MS).toISOString().slice(0, 10);

/** Bugünün hâlâ çalışılabilecek payı (0-1): sabah 1, akşam 0. */
function restOfToday(now: Date): number {
  const [h, m] = trClockOf(now).time.split(':').map(Number);
  return Math.min(1, Math.max(0, (DAY_END - h - m / 60) / (DAY_END - DAY_START)));
}

/**
 * Sıradaki işlerin bittiği günler (YYYY-MM-DD). Pazartesi-cumartesi çalışılır, tatiller bilinmez. Süresi bilinmeyen iş 0
 * verilir: önündekiler bitmeden bitmiş sayılmaz.
 */
export function finishDays(minutes: number[], perDay: number, now: Date): string[] {
  let day = trDayIndex(now);
  let left = isSunday(day) ? 0 : perDay * restOfToday(now);
  if (left <= 0) {
    day = nextWorkday(day);
    left = perDay;
  }
  return minutes.map((need) => {
    while (need > left + 0.001) {
      need -= left;
      day = nextWorkday(day);
      left = perDay;
    }
    left -= need;
    return iso(day);
  });
}

/** Önerilen gün: işin bittiği günden sonraki çalışma günü (malzeme takma, temizlik, bekleme payı). */
export const withMargin = (day: string): string => iso(nextWorkday(Date.parse(`${day}T00:00:00Z`) / DAY_MS));

export interface LoadJob {
  id: string;
  quoteId: string | null;
  plateId: string | null;
  serviceTypeId: string | null;
  billingUnit: string;
  quantity: number;
  widthMm: number | null;
  heightMm: number | null;
  quantityValue: number;
  estimatedMinutes: number | null;
}

export type MinutesSource = 'manual' | 'iyicam' | 'billed' | 'area';

/** İşin alanı (m²); ölçüsü bilinmiyorsa 0. */
export function jobAreaM2(j: LoadJob): number {
  if (j.serviceTypeId) return 0;
  if (j.widthMm && j.heightMm) return (j.widthMm * j.heightMm * j.quantity) / 1e6;
  return j.billingUnit === (MeasurementType.AREA as string) ? j.quantityValue : 0;
}

/**
 * iyiCAM süresi teklifin bütününe gelir: raporda adı geçen plakaların işlerine alanlarıyla orantılı bölünür (alan yoksa eşit).
 * `jobs`: teklifin bitmişler dahil bütün işleri; yoksa biten işin payı kalanlara eklenirdi.
 */
export function splitCamMinutes(total: number, plateIds: (string | null)[], jobs: LoadJob[]): Map<string, number> {
  const cuts = jobs.filter((j) => !j.serviceTypeId);
  const named = cuts.filter((j) => j.plateId && plateIds.includes(j.plateId));
  const target = named.length ? named : cuts;
  const areas = target.map(jobAreaM2);
  const sum = areas.reduce((a, b) => a + b, 0);
  return new Map(target.map((j, i) => [j.id, sum > 0 ? (total * areas[i]) / sum : total / target.length]));
}

/** İşin tahmini süresi: elle yazılan, iyiCAM'den gelen, süreyle ücretlenen, m² başına dakikadan bulunan; yoksa null. */
export function jobMinutes(
  j: LoadJob,
  cam: number | undefined,
  minutesPerM2: number | null,
): { minutes: number; source: MinutesSource } | null {
  if (j.estimatedMinutes != null) return { minutes: j.estimatedMinutes, source: 'manual' };
  if (cam) return { minutes: cam, source: 'iyicam' };
  if (j.billingUnit === (MeasurementType.TIME as string) && j.quantityValue > 0) return { minutes: j.quantityValue * 60, source: 'billed' };
  const area = minutesPerM2 ? jobAreaM2(j) : 0;
  return area > 0 ? { minutes: area * minutesPerM2!, source: 'area' } : null;
}
