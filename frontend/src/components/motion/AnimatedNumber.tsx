import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion, tween } from '../../lib/motion';

/**
 * 03 Sayı sayacı: değer değişince eski değerden yenisine kısa sürede sayarak gelir.
 * Sayım sürerken yeni değer gelirse o anda ekranda görünen sayıdan devam eder (yarıda kesilebilir).
 * İlk gösterimde sayılmaz (sayfa açılışında tutarlar hemen okunur); `fromZero` verilirse
 * her açılışta 0'dan sayarak gelir (rapor KPI'ları). Hareket azaltma tercihinde sayım yapılmaz.
 */
export function AnimatedNumber({
  value,
  format,
  duration,
  className,
  fromZero = false,
}: {
  value: number;
  format: (n: number) => string;
  duration?: number;
  className?: string;
  fromZero?: boolean;
}) {
  const initial = fromZero && !prefersReducedMotion() ? 0 : value;
  const [shown, setShown] = useState(initial);
  const shownRef = useRef(initial);
  const ms = duration ?? (fromZero ? 900 : 550);
  const raf = useRef(0);

  useEffect(() => {
    const from = shownRef.current;
    if (!Number.isFinite(value) || from === value) return;
    if (prefersReducedMotion()) {
      shownRef.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    cancelAnimationFrame(raf.current);
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const v = t >= 1 ? value : tween(from, value, t);
      shownRef.current = v;
      setShown(v);
      if (t < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [value, ms]);

  return (
    <span className={className}>
      {/* Ekran okuyucu ara değerleri değil, son değeri okur. */}
      <span aria-hidden>{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
