import { subscribeToasts } from './toast';

/**
 * Hata titremesi (sistem geneli): eksik/hatalı alan ya da hata veren düğme kısa titrer, alan kırmızı olur ve ekrana
 * gelir. "Hareketi azalt" açıksa yalnız renk değişir (styles/index.css).
 */
const FIELD = 'input, select, textarea';

export function shake(el: Element | null | undefined): void {
  if (!el) return;
  el.classList.remove('st-shake');
  // Üst üste hatada animasyon baştan oynasın.
  void (el as HTMLElement).offsetWidth;
  el.classList.add('st-shake');
  el.addEventListener('animationend', () => el.classList.remove('st-shake'), { once: true });
}

/** Formda gösterilecek ilk hata: önce işaretli alan, sonra hata yazısı. */
export function firstProblem(root: ParentNode): Element | null {
  return root.querySelector('[aria-invalid="true"], [data-st-invalid]') ?? root.querySelector('[role="alert"]');
}

let lastAction: { el: Element; at: number } | null = null;

export function installErrorShake(): void {
  // Tarayıcının kendi denetimi (boş zorunlu alan, geçersiz sayı ...).
  document.addEventListener(
    'invalid',
    (e) => {
      const el = e.target as HTMLElement;
      if (!el.matches?.(FIELD)) return;
      el.setAttribute('data-st-invalid', '');
      shake(el);
    },
    true,
  );
  const clear = (e: Event) => (e.target as Element).removeAttribute?.('data-st-invalid');
  document.addEventListener('input', clear, true);
  document.addEventListener('change', clear, true);

  document.addEventListener('click', (e) => {
    const el = (e.target as Element).closest?.('button, [role="button"], input[type="submit"]');
    if (el) lastAction = { el, at: Date.now() };
  }, true);

  // Kendi denetimini yapan formlar: gönderince çıkan ilk hata görünür yere gelir ve titrer.
  document.addEventListener('submit', (e) => {
    const form = e.target as HTMLFormElement;
    window.setTimeout(() => {
      const p = form.isConnected ? firstProblem(form) : null;
      if (!p) return;
      p.scrollIntoView({ block: 'center', behavior: 'smooth' });
      shake(p);
    }, 60);
  }, true);

  // İşlem sunucudan geri çevrildi: basılan düğme titrer (en çok 20 sn önce basılmışsa).
  let seen = 0;
  subscribeToasts((items) => {
    const err = items.filter((t) => t.tone === 'error' && t.id > seen).pop();
    seen = Math.max(seen, ...items.map((t) => t.id), 0);
    if (err && lastAction && lastAction.el.isConnected && Date.now() - lastAction.at < 20_000) shake(lastAction.el);
  });
}
