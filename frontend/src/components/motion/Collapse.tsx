import { useEffect, useRef, useState, type ReactNode } from 'react';
import { prefersReducedMotion } from '../../lib/motion';

/**
 * 04 Açılan bölüm: içerik yükseklik animasyonuyla açılır ve kapanır. Kapanırken içerik
 * animasyon bitene kadar yerinde kalır, sonra kaldırılır. Açılış bitince taşma serbest
 * bırakılır (içerideki açılır listeler kesilmez). Ortada tekrar basılırsa geri döner.
 */
export function Collapse({
  open,
  children,
  className = '',
}: {
  open: boolean;
  children: ReactNode;
  className?: string;
}) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(open);
  const [settled, setSettled] = useState(open);
  const timer = useRef<number>();

  useEffect(() => {
    window.clearTimeout(timer.current);
    if (open) {
      setMounted(true);
      setSettled(false);
      if (prefersReducedMotion()) {
        setShown(true);
        setSettled(true);
        return;
      }
      // Bir kare kapalı çizilsin ki açılış geçişi başlasın.
      const r = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
      timer.current = window.setTimeout(() => setSettled(true), 380);
      return () => cancelAnimationFrame(r);
    }
    setSettled(false);
    setShown(false);
    if (prefersReducedMotion()) {
      setMounted(false);
      return;
    }
    timer.current = window.setTimeout(() => setMounted(false), 340);
  }, [open]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (!mounted) return null;
  return (
    <div className={`st-collapse ${className}`} data-open={shown} data-settled={settled}>
      <div>{children}</div>
    </div>
  );
}
