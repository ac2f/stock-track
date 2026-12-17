import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion, tween } from '../../lib/motion';

/**
 * 03 Sayı sayacı: değer değişince eski değerden yenisine kısa sürede sayarak gelir.
 * Sayım sürerken yeni değer gelirse o anda ekranda görünen sayıdan devam eder (yarıda kesilebilir).
 * İlk gösterimde sayılmaz (sayfa açılışında tutarlar hemen okunur).
 */
export function AnimatedNumber({
  value,
  format,
  duration = 550,
  className,
}: {
  value: number;
  format: (n: number) => string;
  duration?: number;
  className?: string;
}) {
  const [shown, setShown] = useState(value);
  const shownRef = useRef(value);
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
      const t = Math.min(1, (now - start) / duration);
      const v = t >= 1 ? value : tween(from, value, t);
      shownRef.current = v;
      setShown(v);
      if (t < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [value, duration]);

  return (
    <span className={className}>
      {/* Ekran okuyucu ara değerleri değil, son değeri okur. */}
      <span aria-hidden>{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
