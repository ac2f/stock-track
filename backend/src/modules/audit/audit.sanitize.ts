/**
 * Denetim kaydına giden verinin temizlenmesi. Kayıtlar yıllarca saklanır ve
 * işletme yöneticisi okur: parola özeti, oturum/portal jetonu, API anahtarı
 * gibi alanlar ASLA yazılmaz (değer yerine yalnız "değişti" işareti kalır);
 * çok büyük gövdeler kısaltılır.
 */

/** Adı bu kalıba uyan alanın değeri yazılmaz. */
export const SENSITIVE_KEY =
  /(pass(word|wd)?|parola|sifre|şifre|secret|token|api[_-]?key|private[_-]?key|authorization|cookie|otp|hash|pin(_?code)?$|cvv|card[_-]?number|iban_secret|encryption|decryption)/i;

/** Hassas alanın yerine yazılan işaret. */
export const REDACTED = '[gizli]';

const MAX_STRING = 300;
const MAX_ARRAY = 25;
const MAX_KEYS = 60;
const MAX_DEPTH = 4;
/** Bir kaydın `changes` alanının JSON olarak en çok boyutu (bayt). */
export const MAX_CHANGES_BYTES = 8_000;

export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY.test(key);
}

/** Değeri denetim kaydına yazılabilir hale getirir (hassas alanlar, boyut, derinlik). */
export function sanitize(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value ?? null;
  if (typeof value === 'string') {
    return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…(${value.length})` : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (Buffer.isBuffer(value)) return `[ikili veri ${value.length} bayt]`;
  if (typeof value === 'function' || typeof value === 'symbol') return undefined;
  if (depth >= MAX_DEPTH) return '[…]';
  if (Array.isArray(value)) {
    const out = value.slice(0, MAX_ARRAY).map((v) => sanitize(v, depth + 1));
    if (value.length > MAX_ARRAY) out.push(`…(+${value.length - MAX_ARRAY})`);
    return out;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    const entries = Object.entries(value as Record<string, unknown>);
    for (const [k, v] of entries.slice(0, MAX_KEYS)) {
      if (isSensitiveKey(k)) {
        out[k] = REDACTED;
        continue;
      }
      const s = sanitize(v, depth + 1);
      if (s !== undefined) out[k] = s;
    }
    if (entries.length > MAX_KEYS) out['…'] = `+${entries.length - MAX_KEYS} alan`;
    return out;
  }
  return String(value);
}

/** `changes` nesnesini temizler ve boyutunu sınırlar (aşarsa kısaltılmış özet döner). */
export function sanitizeChanges(changes: unknown): Record<string, unknown> | null {
  if (changes === null || changes === undefined) return null;
  const clean = sanitize(changes);
  const obj: Record<string, unknown> =
    clean && typeof clean === 'object' && !Array.isArray(clean)
      ? (clean as Record<string, unknown>)
      : { value: clean };
  const json = JSON.stringify(obj);
  if (Buffer.byteLength(json) <= MAX_CHANGES_BYTES) return obj;
  return { truncated: true, keys: Object.keys(obj).slice(0, MAX_KEYS), preview: json.slice(0, 1_000) };
}

function comparable(v: unknown): string {
  if (v === undefined || v === null || v === '') return '';
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'number' || typeof v === 'string') {
    // "12.50" (numeric sütun) ile 12.5 aynı değerdir.
    const n = Number(v);
    if (typeof v === 'number' || (/^-?\d+(\.\d+)?$/.test(v) && Number.isFinite(n))) return String(n);
    return v;
  }
  return JSON.stringify(v);
}

/**
 * İki kaydın farkı: `{ alan: [önce, sonra] }`. Yalnız değişen alanlar; hassas
 * alanlarda değerler yerine `[gizli]` yazılır (değiştiği yine görünür).
 * `fields` verilirse yalnız o alanlara bakılır.
 */
export function diff(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown> | null | undefined,
  fields?: readonly string[],
): Record<string, [unknown, unknown]> {
  const out: Record<string, [unknown, unknown]> = {};
  const keys = fields ?? [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])];
  for (const k of keys) {
    if (k === 'updatedAt' || k === 'updated_at') continue;
    const b = before?.[k];
    const a = after?.[k];
    if (typeof b === 'object' && b !== null && !(b instanceof Date) && !Array.isArray(b)) continue;
    if (typeof a === 'object' && a !== null && !(a instanceof Date) && !Array.isArray(a)) continue;
    if (comparable(b) === comparable(a)) continue;
    out[k] = isSensitiveKey(k) ? [REDACTED, REDACTED] : [sanitize(b ?? null), sanitize(a ?? null)];
  }
  return out;
}
