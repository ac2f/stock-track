import { fold } from './search';

/** Dosya adında kullanılacak kısa ad: ASCII, küçük harf, en çok 40 karakter (boş dönebilir). */
export const nameSlug = (name: string): string =>
  fold(name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');

/**
 * Cari ekstre indirme adı (PDF/CSV):
 *  - İki uçlu aralık        → ekstre-ad_01.11.2026-30.11.2026
 *  - Yalnız başlangıç       → ekstre-ad_01.11.2026-16.12.2026_14.35
 *  - Son borç kapatmadan    → ekstre-ad_12.11.2026-16.12.2026_14.35
 *  - Tümü / hiç kapanmamış  → ekstre-ad_<ilk hareket>-16.12.2026_14.35
 * Geçmiş uç yalnız TARİH, "bugün" ucu tarih + saat:dakika taşır (yerel saat).
 */
export interface StatementNameInput {
  slug: string;
  from?: string;
  to?: string;
  lastSettledAt?: string | null;
  firstEntryAt?: string | null;
  ext: 'pdf' | 'csv';
  now?: Date;
}

const p2 = (n: number) => String(n).padStart(2, '0');

function dayPart(value: string): string | null {
  // "YYYY-MM-DD" yerel gün; zaman damgası yerel saate çevrilir.
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}`;
}

export function statementFileName(i: StatementNameInput): string {
  const now = i.now ?? new Date();
  const nowPart = `${p2(now.getDate())}.${p2(now.getMonth() + 1)}.${now.getFullYear()}_${p2(now.getHours())}.${p2(now.getMinutes())}`;
  const end = i.to ? dayPart(i.to) ?? i.to : nowPart;
  const start = i.from ?? i.lastSettledAt ?? i.firstEntryAt ?? null;
  const startPart = start ? dayPart(start) : null;
  const range = startPart ? `${startPart}-${end}` : end;
  return `ekstre-${i.slug}_${range}.${i.ext}`;
}
