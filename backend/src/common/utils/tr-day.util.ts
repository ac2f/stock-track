/**
 * Türkiye gününün sınırları (2016'dan beri sabit +03:00). Sunucunun saat dilimine
 * bağlı değildir: Docker'da sunucu UTC çalışır.
 */
const TR_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;

/** Anın Türkiye'deki gün numarası (sıralama ve gün karşılaştırması için). */
export function trDayIndex(at: Date | string): number {
  return Math.floor((new Date(at).getTime() + TR_OFFSET_MS) / DAY_MS);
}

/** `YYYY-MM-DD` gününün (ya da bir anın düştüğü günün) başı. */
export function trDayStartOf(day: string): Date {
  const index = /^\d{4}-\d{2}-\d{2}$/.test(day)
    ? Math.floor(Date.parse(`${day}T00:00:00Z`) / DAY_MS)
    : trDayIndex(day);
  return new Date(index * DAY_MS - TR_OFFSET_MS);
}

/** Aynı günün son anı (23:59:59.999): bitiş süzgeci günün tamamını kapsar. */
export function trDayEndOf(day: string): Date {
  return new Date(trDayStartOf(day).getTime() + DAY_MS - 1);
}
