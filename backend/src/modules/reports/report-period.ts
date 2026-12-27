import { todayIn } from '../processing/services/recurring-date.util';

const DAY_MS = 86_400_000;

/** Türkiye saatine göre bir günün başı (Türkiye 2016'dan beri sabit +03:00). */
export function trDayStart(day: string): Date {
  return new Date(`${day.slice(0, 10)}T00:00:00+03:00`);
}

export interface ReportPeriod {
  /** Dahil. */
  start: Date;
  /** Hariç (bitiş gününün ertesi 00:00); bitiş verilmezse sınır yok. */
  end?: Date;
}

/**
 * Rapor dönemi: `from`/`to` YYYY-MM-DD (ikisi de dahil) Türkiye saatiyle gün sınırlarına çevrilir.
 * İkisi de yoksa içinde bulunulan ay; yalnız `to` varsa başlangıç sınırsızdır (ay başı alınırsa geçmiş bir
 * bitişte dönem ters döner, rapor boş çıkardı). Sunucu saat dilimine (Docker'da UTC) bağlı değildir;
 * `to` gününün tamamı dahildir (önceden `to` 00:00 UTC'de kesiliyor, son gün düşüyordu).
 */
export function reportPeriod(from?: string, to?: string, now = new Date()): ReportPeriod {
  const today = todayIn('Europe/Istanbul', now);
  const start = !from && to ? new Date(0) : trDayStart(from || `${today.slice(0, 8)}01`);
  const end = to ? new Date(trDayStart(to).getTime() + DAY_MS) : undefined;
  return { start, end };
}

/** Bugünün [başı, ertesi gün başı) aralığı (Türkiye saati). */
export function todayPeriod(now = new Date()): Required<ReportPeriod> {
  const start = trDayStart(todayIn('Europe/Istanbul', now));
  return { start, end: new Date(start.getTime() + DAY_MS) };
}
