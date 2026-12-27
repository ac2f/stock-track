import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Merkezde `POST /sync/push`, her işlemi uygulamanın KENDİ uçlarına
 * (127.0.0.1) iç istek olarak gönderir; böylece doğrulama, yetki, iş
 * kuralları ve tekrar koruması aynen çalışır. İç isteği dışarıdan gelenden
 * ayıran bu başlık değeridir: JWT anahtarından türetilir (cluster'daki bütün
 * süreçlerde aynıdır, dışarı hiç verilmez).
 */
export const REPLAY_HEADER = 'x-sync-replay';
export const REPLAY_RESULT_HEADER = 'x-sync-created';

export function replaySecret(jwtAccessSecret: string): string {
  return createHmac('sha256', jwtAccessSecret).update('stocktrack-sync-replay-v1').digest('hex');
}

export function isReplaySecret(candidate: string | undefined, secret: string): boolean {
  if (!candidate) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Başlıkta taşınan JSON (base64url). */
export function encodeHeaderJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

/** Yanıt başlığı için üst sınır (Node başlıkların toplamında 16 KB'tan sonra yanıtı reddeder). */
const RESULT_MAX = 8 * 1024;

/**
 * Merkezde açılan kayıtlar ve belge numaraları. Yanıt başlığına sığmazsa kısaltılır: önce kayıt listesinden her tablonun
 * ilk satırı kalır, sonra uzun değerler (toplu stok girişinin kodları) düşer. Yalnız bilgi içindir; yerel sunucu
 * kayıtları zaten merkezden yeniden alır.
 */
export function encodeResultHeader(created: {
  inserted: { table: string; id: string }[];
  docNos: Record<string, string>;
}): string {
  const full = encodeHeaderJson(created);
  if (full.length <= RESULT_MAX) return full;
  const seen = new Set<string>();
  const inserted = created.inserted.filter((x) => !seen.has(x.table) && !!seen.add(x.table));
  const short = encodeHeaderJson({ inserted, docNos: created.docNos, truncated: true });
  if (short.length <= RESULT_MAX) return short;
  const docNos = Object.fromEntries(Object.entries(created.docNos).filter(([, v]) => v.length <= 200));
  return encodeHeaderJson({ inserted, docNos, truncated: true });
}

export function decodeHeaderJson<T>(value: string | undefined): T | undefined {
  if (!value) return undefined;
  try {
    return JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as T;
  } catch {
    return undefined;
  }
}
