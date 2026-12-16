import type { Appointment, ProofStatus } from '../../api/field.api';

/** Sunucudaki sınırın aynısı (backend common/files/upload-check.util.ts). */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const ACCEPT = 'image/png,image/jpeg,image/webp,application/pdf';

/** Seçilen dosya için istemci tarafı ön kontrol; hata iletisi ya da null. Asıl doğrulama sunucudadır. */
export function checkUpload(file: { size: number; type: string }): string | null {
  if (file.size === 0) return 'Dosya boş.';
  if (file.size > MAX_UPLOAD_BYTES) return `Dosya en çok ${MAX_UPLOAD_BYTES / 1024 / 1024} MB olabilir.`;
  if (file.type && !ACCEPT.split(',').includes(file.type)) return 'Yalnız fotoğraf (JPG, PNG, WebP) ya da PDF eklenebilir.';
  return null;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const PROOF_TONE: Record<ProofStatus, string> = {
  pending: 'bg-amber-100 text-amber-800',
  approved: 'bg-emerald-100 text-emerald-800',
  revision: 'bg-red-100 text-red-800',
  withdrawn: 'bg-slate-100 text-slate-500',
};

/** Yerel günün başı (00:00) — `days` gün sonrası için. */
export function dayStart(base: Date, days = 0): Date {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
  return d;
}

/** Haftanın Pazartesi'si (yerel). */
export function weekStart(base: Date): Date {
  const d = dayStart(base);
  const dow = (d.getDay() + 6) % 7; // Pzt = 0
  return dayStart(d, -dow);
}

/** Randevuları yerel güne göre gruplar (anahtar: YYYY-AA-GG). */
export function groupByDay(items: Appointment[]): Map<string, Appointment[]> {
  const m = new Map<string, Appointment[]>();
  for (const a of items) {
    const d = new Date(a.startsAt);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    m.set(key, [...(m.get(key) ?? []), a]);
  }
  return m;
}

export const dayKey = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** <input type="datetime-local"> değeri (yerel) → ISO. Geçersizse null. */
export function localInputToIso(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** ISO → <input type="datetime-local"> değeri (yerel). */
export function isoToLocalInput(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Yeni randevu varsayılanı: BUGÜN, bir sonraki tam saat (yerel) → "YYYY-MM-DDTHH:mm". */
export function nextHourLocalInput(now: Date = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1, 0);
  // Gece 23:xx'te ertesi güne taşmasın: bugünün son dakikası.
  const same = d.getDate() === now.getDate();
  const p = (n: number) => String(n).padStart(2, '0');
  const y = now.getFullYear(), m = p(now.getMonth() + 1), day = p(now.getDate());
  return same ? `${y}-${m}-${day}T${p(d.getHours())}:00` : `${y}-${m}-${day}T23:59`;
}
