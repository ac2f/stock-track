import { SPRING, prefersReducedMotion } from '../../lib/motion';

const ACTIVE = '[aria-selected="true"], [aria-pressed="true"], [aria-current="location"], [aria-current="page"]';

/**
 * Kayan sekme göstergesi. Sekme kutusuna ref olarak verilir:
 *   <div ref={slideTabs} role="tablist">…</div>
 * Seçili sekmenin kendi zemini (renk, gölge, köşe) okunup altta kayan bir parçaya taşınır;
 * sekme değişince parça yaylı bir hareketle yeni sekmeye gider. Sekmeler alt satıra
 * sarılsa da çalışır (üst/sol/genişlik/yükseklik birlikte değişir).
 */
export function slideTabs(el: HTMLElement | null): void {
  // React ayrılırken null ile çağırır; gözlemciler öğeyle birlikte çöpe gider.
  if (!el || el.hasAttribute('data-st-tabs')) return;
  el.setAttribute('data-st-tabs', '');

  el.setAttribute('data-slide-tabs', '');
  const ind = document.createElement('span');
  ind.className = 'st-tab-ind';
  ind.setAttribute('aria-hidden', 'true');
  el.insertBefore(ind, el.firstChild);
  let placed = false;
  let raf = 0;

  const items = () => Array.from(el.children).filter((c): c is HTMLElement => c !== ind) as HTMLElement[];

  const place = () => {
    raf = 0;
    if (!ind.isConnected) el.insertBefore(ind, el.firstChild);
    const kids = items();
    const active = kids.find((k) => k.matches(ACTIVE));
    kids.forEach((k) => k.removeAttribute('data-tab-on'));
    if (!active) {
      ind.style.opacity = '0';
      return;
    }
    // Seçili sekmenin gerçek görünümünü (zemin, gölge, köşe) okuyup göstergeye taşı.
    const cs = getComputedStyle(active);
    const bg = cs.backgroundColor;
    const hasBg = bg && bg !== 'transparent' && !/rgba\(0, 0, 0, 0\)/.test(bg);
    if (!hasBg) {
      ind.style.opacity = '0';
      return;
    }
    ind.style.backgroundColor = bg;
    ind.style.boxShadow = cs.boxShadow;
    ind.style.borderRadius = cs.borderRadius;
    active.setAttribute('data-tab-on', '');
    const animate = placed && !prefersReducedMotion();
    ind.style.transition = animate
      ? `transform .32s ${SPRING}, width .32s ${SPRING}, height .32s ${SPRING}, background-color .2s ease`
      : 'none';
    ind.style.width = `${active.offsetWidth}px`;
    ind.style.height = `${active.offsetHeight}px`;
    ind.style.transform = `translate(${active.offsetLeft}px, ${active.offsetTop}px)`;
    ind.style.opacity = '1';
    placed = true;
  };
  const schedule = () => {
    if (!raf) raf = requestAnimationFrame(place);
  };

  place();
  const mo = new MutationObserver(schedule);
  mo.observe(el, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['aria-selected', 'aria-pressed', 'aria-current', 'class'],
  });
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
  ro?.observe(el);
}
