import { fromKurus, toKurus } from '../../common/money/vat-calc';

export interface ScheduleRow {
  seq: number;
  dueDate: string;
  amount: number;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** `start` (YYYY-AA-GG) + `months` ay; ayın günü hedef ayda yoksa ayın son gününe iner (31 Ocak + 1 ay = 28/29 Şubat). */
export function addMonths(start: string, months: number): string {
  const [y, m, d] = start.split('-').map(Number);
  const total = y * 12 + (m - 1) + months;
  const ty = Math.floor(total / 12);
  const tm = (total % 12) + 1;
  const last = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  return `${ty}-${pad(tm)}-${pad(Math.min(d, last))}`;
}

/**
 * Eşit taksit planı: toplam kuruşa çevrilir; bölümden artan kuruşlar İLK taksitlere birer kuruş dağıtılır
 * (taksitler en çok 1 kuruş farklı olur, toplam kuruşu kuruşuna tutar). İlk vade `firstDue`,
 * sonrakiler `intervalMonths` ay arayla.
 */
export function buildSchedule(
  total: number,
  count: number,
  firstDue: string,
  intervalMonths = 1,
): ScheduleRow[] {
  const kurus = toKurus(total);
  if (kurus <= 0 || count < 1) return [];
  const base = Math.floor(kurus / count);
  const rem = kurus - base * count;
  return Array.from({ length: count }, (_, i) => ({
    seq: i + 1,
    dueDate: addMonths(firstDue, i * intervalMonths),
    amount: fromKurus(base + (i < rem ? 1 : 0)),
  }));
}
