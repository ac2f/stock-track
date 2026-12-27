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

/** Anın Türkiye'deki günü (`YYYY-MM-DD`). "Bugün" için `trDay(ShopContext.now())`: `toISOString()` gece 03:00'e dek dünü verir. */
export function trDay(at: Date | string): string {
  return new Date(trDayIndex(at) * DAY_MS).toISOString().slice(0, 10);
}

/** Anın Türkiye'deki günü ve saati (`HH:mm:ss`). */
export function trClockOf(at: Date | string): { day: string; time: string } {
  const [day, time] = new Date(new Date(at).getTime() + TR_OFFSET_MS).toISOString().split('T');
  return { day, time: time.slice(0, 8) };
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

const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Liste süzgecinin başlangıcı: yalnız gün verildiyse Türkiye gününün başı, saat verildiyse o an. */
export function filterFrom(value: string): Date {
  return isDay(value) ? trDayStartOf(value) : new Date(value);
}

/** Liste süzgecinin bitişi: yalnız gün verildiyse günün tamamı dahildir, saat verildiyse o an. */
export function filterTo(value: string): Date {
  return isDay(value) ? trDayEndOf(value) : new Date(value);
}

/** Geçerlilik günü geçti mi? Son gün dahildir: yalnız gün yazılan tarih o günün sonuna kadar geçerlidir. */
export function validityPassed(until: Date | string | null | undefined, now = Date.now()): boolean {
  if (!until) return false;
  const at = new Date(until);
  // Yalnız gün verilen tarih UTC gece yarısı olarak saklanır; Türkiye'de de aynı güne düşer (03:00).
  return trDayIndex(new Date(now)) > trDayIndex(at);
}

/** Belgede ve dosyada görünen gün (GG.AA.YYYY), Türkiye saatine göre: sunucu UTC'de çalışır, gece işlemi bir gün geri düşerdi. */
export function trDateText(at: Date | string): string {
  return new Date(at).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' });
}
