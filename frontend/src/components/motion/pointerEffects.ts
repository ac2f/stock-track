import { prefersReducedMotion } from '../../lib/motion';

/** Fareli (ince imleçli, üzerine gelinebilen) cihaz mı? Telefonda/tablette mıknatıs ve ışık çalışmaz. */
function finePointer(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
}

/** Mıknatısın en çok kayma payı (px). */
const PULL = 6;

/** İmlecin öğe merkezine göre konumundan kayma payı: kenara doğru artar, PULL ile sınırlı. */
export function magneticOffset(
  pointer: { x: number; y: number },
  rect: { left: number; top: number; width: number; height: number },
): { x: number; y: number } {
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const nx = rect.width ? (pointer.x - cx) / (rect.width / 2) : 0;
  const ny = rect.height ? (pointer.y - cy) / (rect.height / 2) : 0;
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  return { x: Math.round(clamp(nx) * PULL * 10) / 10, y: Math.round(clamp(ny) * PULL * 0.6 * 10) / 10 };
}

/**
 * 05 Mıknatıslı düğme (ref olarak verilir): fare üzerindeyken düğme imlece doğru birkaç piksel
 * kayar, çıkınca yaylanarak yerine döner. Yalnızca masaüstünde ve "hareketi azalt" kapalıyken.
 */
export function magnetic(el: HTMLElement | null): void {
  if (!el || el.hasAttribute('data-st-magnetic')) return;
  el.setAttribute('data-st-magnetic', '');
  if (!finePointer() || prefersReducedMotion()) return;
  el.classList.add('st-magnetic');
  el.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const o = magneticOffset({ x: e.clientX, y: e.clientY }, el.getBoundingClientRect());
    el.style.setProperty('--mx', `${o.x}px`);
    el.style.setProperty('--my', `${o.y}px`);
  });
  el.addEventListener('pointerleave', () => {
    el.style.setProperty('--mx', '0px');
    el.style.setProperty('--my', '0px');
  });
}

/**
 * 06 İmleç ışığı: `.st-spotlight` sınıflı kartlarda imlecin altında hafif bir parıltı.
 * Tek bir belge dinleyicisi yeter; yalnızca masaüstünde kurulur.
 */
export function installSpotlight(): void {
  if (!finePointer()) return;
  let last: HTMLElement | null = null;
  document.addEventListener(
    'pointermove',
    (e) => {
      const t = (e.target as Element | null)?.closest?.('.st-spotlight') as HTMLElement | null;
      if (last && last !== t) last.removeAttribute('data-lit');
      last = t;
      if (!t) return;
      const r = t.getBoundingClientRect();
      t.style.setProperty('--sx', `${e.clientX - r.left}px`);
      t.style.setProperty('--sy', `${e.clientY - r.top}px`);
      t.setAttribute('data-lit', '');
    },
    { passive: true },
  );
}
