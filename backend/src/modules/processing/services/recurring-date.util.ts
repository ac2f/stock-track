/** Tekrarlayan iş tarih hesabı (YYYY-MM-DD, saat dilimsiz takvim günü). `day`: ayın istenen günü (31 → Şubat'ta 28, Mart'ta yine 31). */

export function addPeriod(iso: string, period: 'week' | 'month', every: number, day?: number | null): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const n = Math.max(1, Math.floor(every) || 1);
  if (period === 'week') {
    const t = new Date(Date.UTC(y, m - 1, d + 7 * n));
    return t.toISOString().slice(0, 10);
  }
  // Ay sonu taşmaz: 31 Ocak + 1 ay → 28/29 Şubat.
  const target = new Date(Date.UTC(y, m - 1 + n, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day || d, lastDay));
  return target.toISOString().slice(0, 10);
}

/** Bugünden sonraki ilk çalışma günü (gecikmiş birikmiş dönemler atlanır: tek iş açılır). */
export function nextAfter(iso: string, today: string, period: 'week' | 'month', every: number, day?: number | null): string {
  let next = addPeriod(iso, period, every, day);
  for (let i = 0; next <= today && i < 1000; i++) next = addPeriod(next, period, every, day);
  return next;
}

/** Türkiye takvim günü (YYYY-MM-DD). */
export function todayIn(timeZone = 'Europe/Istanbul', now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
