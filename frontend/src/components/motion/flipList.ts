import { EASE_OUT, flipDelta, prefersReducedMotion, translateOf } from '../../lib/motion';

type Pos = { x: number; y: number };

/**
 * 10 Animasyonlu sıralama (FLIP). Liste kutusuna ref olarak verilir; kutunun doğrudan
 * çocukları sıralama/filtre değişince sıçramak yerine yeni yerlerine kayar, yeni gelenler
 * belirerek girer. Kayma sürerken liste yine değişirse eleman o anda göründüğü yerden
 * yeni yerine döner (yarıda kesilebilir).
 */
export function flipList(el: HTMLElement | null): void {
  // React ayrılırken null ile çağırır; gözlemciler öğeyle birlikte çöpe gider.
  if (!el || el.hasAttribute('data-st-flip')) return;
  el.setAttribute('data-st-flip', '');

  // Son bilinen YERLEŞİM konumları (animasyon payı hariç), kutuya göre.
  const pos = new WeakMap<Element, Pos>();
  const layoutOf = (child: Element, box: DOMRect): Pos => {
    const r = child.getBoundingClientRect();
    const t = translateOf(getComputedStyle(child).transform);
    return { x: r.left - box.left - t.x, y: r.top - box.top - t.y };
  };
  const snapshot = () => {
    const box = el.getBoundingClientRect();
    for (const c of Array.from(el.children)) pos.set(c, layoutOf(c, box));
  };
  snapshot();

  const onMutate = () => {
    const box = el.getBoundingClientRect();
    const reduce = prefersReducedMotion();
    // Çok uzun listelerde (yüzlerce satır) yalnızca yerleşimi güncelle.
    const kids = Array.from(el.children) as HTMLElement[];
    if (reduce || kids.length > 150) {
      snapshot();
      return;
    }
    for (const c of kids) {
      const before = pos.get(c);
      // Çalışan kayma varsa elemanın şu an GÖRÜNDÜĞÜ yer: eski yerleşim + o anki kayma.
      const live = translateOf(getComputedStyle(c).transform);
      c.getAnimations?.().forEach((a) => a.cancel());
      const after = layoutOf(c, box);
      pos.set(c, after);
      if (!before) {
        c.animate?.(
          [
            { opacity: 0, transform: 'scale(0.98)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 200, easing: EASE_OUT },
        );
        continue;
      }
      const d = flipDelta({ x: before.x + live.x, y: before.y + live.y }, after);
      if (!d) continue;
      c.animate?.([{ transform: `translate(${d.dx}px, ${d.dy}px)` }, { transform: 'none' }], {
        duration: 300,
        easing: EASE_OUT,
      });
    }
  };

  const mo = new MutationObserver(onMutate);
  mo.observe(el, { childList: true });
  // İçerideki bir kart açılıp kapanınca yerleşim değişir: konumları tazele.
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => snapshot()) : null;
  ro?.observe(el);
}
