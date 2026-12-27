import { readFileSync } from 'node:fs';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import { describe, expect, it } from 'vitest';

const VARIANTS = ['btn-primary', 'btn-secondary', 'btn-ghost', 'btn-danger', 'btn-danger-soft', 'btn-warning', 'btn-success'];

/** Seçici bu sınıflara uyuyor mu? Yalnız `.sınıf` ve `:not([class*='…'])` kullanan düğme kuralları için. */
function matches(selector: string, className: string): boolean {
  const excluded = [...selector.matchAll(/\[class\*=['"]([^'"]+)['"]\]/g)].map((m) => m[1]);
  const required = [...selector.replace(/:not\([^)]*\)/g, '').matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
  const own = [...className.split(' '), 'dark'];
  return required.every((c) => own.includes(c)) && !excluded.some((part) => className.includes(part));
}

// Vitest .css içeriğini boş verir; dosya doğrudan okunur.
const source: string = readFileSync('src/styles/index.css', 'utf8');

/** Sade düğme kuralının (`.btn:not([class*='bg-'] …):hover`) zemini: açık ve koyu tema. */
const PLAIN = ['#f1f5f9', '#334155'];

describe('düğmelerin fare üstü rengi', () => {
  it('sade düğmenin açık grisi renkli düğmelere bulaşmaz (beyaz yazı kaybolurdu)', async () => {
    const plugin = tailwindcss({ content: [{ raw: ['btn hidden', ...VARIANTS].join(' ') }], darkMode: 'class' });
    const { root } = await postcss([plugin]).process(source, { from: undefined });
    const hover: { selector: string; color: string }[] = [];
    root.walkDecls('background-color', (d) => {
      if (d.parent?.type !== 'rule' || !PLAIN.includes(d.value)) return;
      for (const selector of (d.parent as postcss.Rule).selectors) if (/:not\(\[class\*='bg-'\].*:hover/.test(selector)) hover.push({ selector, color: d.value });
    });
    const colors = (className: string) => hover.filter((h) => matches(h.selector, className)).map((h) => h.color);

    expect(colors('btn')).toEqual(PLAIN);
    expect(colors('btn btn-sm')).toEqual(PLAIN);
    for (const v of VARIANTS) {
      expect([v, colors(v)]).toEqual([v, []]);
      expect([v, colors(`btn ${v} btn-sm`)]).toEqual([v, []]);
    }
  });
});
