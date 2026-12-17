import { useRef, type ReactNode } from 'react';
import { slideDirection } from '../../lib/motion';

/**
 * 09 Kayma yönü: `index` değişince içerik, yeni sekme sağdaysa sağdan, soldaysa soldan
 * kayarak gelir. Takvimde ileri/geri gün için de kullanılır (index = gün sırası).
 */
export function SlideIn({
  index,
  children,
  className = '',
}: {
  index: number;
  children: ReactNode;
  className?: string;
}) {
  const prev = useRef<number | null>(null);
  const dir = useRef<-1 | 0 | 1>(0);
  if (prev.current !== index) {
    dir.current = slideDirection(prev.current, index);
    prev.current = index;
  }
  return (
    <div key={index} className={`${dir.current ? `st-slide-${dir.current}` : ''} ${className}`}>
      {children}
    </div>
  );
}

/** 07 Dönen ok: ▼ ↔ ▲ ya da `side` ile ▸ ↔ ▾ (çeyrek tur). */
export function Chevron({ open, side = false, className = '' }: { open: boolean; side?: boolean; className?: string }) {
  return (
    <span className={`st-chevron ${side ? '' : 'text-xs'} ${className}`} data-open={open} data-side={side} aria-hidden>
      {side ? '▸' : '▼'}
    </span>
  );
}

/** 07 Menü simgesi: üç çizgi açılınca çarpıya dönüşür. */
export function BurgerIcon({ open, className = '' }: { open: boolean; className?: string }) {
  return (
    <span className={`st-burger ${className}`} data-open={open} aria-hidden>
      <i />
      <i />
      <i />
    </span>
  );
}

/** 07 Simge değişince yeni simge dönerek belirir (ör. ⊞ ↔ ☰). */
export function SwapIcon({ icon, className = '' }: { icon: string; className?: string }) {
  return (
    <span key={icon} className={`st-icon-swap ${className}`} aria-hidden>
      {icon}
    </span>
  );
}
