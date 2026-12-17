/**
 * Küçük hareket yardımcıları (kütüphanesiz). Hepsi "hareketi azalt" tercihine uyar ve
 * yarıda kesilebilir: yeni bir değişiklik gelince animasyon bulunduğu yerden yeni hedefe döner.
 */

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** Yaylı his: hafif aşıp yerine oturur. */
export const SPRING = 'cubic-bezier(.34,1.4,.64,1)';
/** Sakin yavaşlayarak durma. */
export const EASE_OUT = 'cubic-bezier(.2,.8,.2,1)';

/** 0→1 ilerlemeyi yavaşlayan eğriye çevirir. */
export function easeOutCubic(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - c, 3);
}

/** Sayı sayacında ara değer: from→to, t∈[0,1]. */
export function tween(from: number, to: number, t: number): number {
  return from + (to - from) * easeOutCubic(t);
}

/**
 * Kayma yönü: yeni sekme eskisinin sağındaysa içerik sağdan gelir (1), solundaysa soldan (-1).
 * Aynı sekme veya ilk açılışta 0 (kayma yok).
 */
export function slideDirection(prev: number | null, next: number): -1 | 0 | 1 {
  if (prev === null || prev === next || prev < 0 || next < 0) return 0;
  return next > prev ? 1 : -1;
}

/**
 * Sıralama animasyonu (FLIP) için fark: elemanın eski görünen yeri ile yeni yerleşim yeri
 * arasındaki kayma. 1 pikselden küçük farklar yok sayılır.
 */
export function flipDelta(
  before: { x: number; y: number },
  after: { x: number; y: number },
): { dx: number; dy: number } | null {
  const dx = before.x - after.x;
  const dy = before.y - after.y;
  return Math.abs(dx) < 1 && Math.abs(dy) < 1 ? null : { dx, dy };
}

/** CSS transform matrisinden kayma payı (çalışan bir animasyonun o anki konumu). */
export function translateOf(transform: string | null | undefined): {
  x: number;
  y: number;
} {
  if (!transform || transform === 'none') return { x: 0, y: 0 };
  const m = /matrix(3d)?\(([^)]+)\)/.exec(transform);
  if (!m) return { x: 0, y: 0 };
  const v = m[2].split(',').map((s) => Number(s.trim()));
  return m[1] ? { x: v[12] || 0, y: v[13] || 0 } : { x: v[4] || 0, y: v[5] || 0 };
}
