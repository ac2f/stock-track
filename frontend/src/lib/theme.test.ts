import { afterEach, describe, expect, it, vi } from 'vitest';
import { installPrintTheme } from './theme';

/** Sahte belge: yalnız sınıflar ve yazdırma olayları. */
function setup(...classes: string[]) {
  const on: Record<string, () => void> = {};
  const cls = new Set(classes);
  const root = { classList: { contains: (c: string) => cls.has(c), add: (c: string) => cls.add(c), remove: (c: string) => cls.delete(c) }, style: { colorScheme: '' } };
  vi.stubGlobal('window', { addEventListener: (n: string, f: () => void) => (on[n] = f), setTimeout: (f: () => void) => f() });
  vi.stubGlobal('document', { documentElement: root });
  installPrintTheme();
  return { on, cls, root };
}

describe('koyu görünümde yazdırma', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('açık renklerle basılır, sonra ekran koyuya döner', () => {
    const { on, cls, root } = setup('dark');
    on.beforeprint();
    expect(cls.has('dark')).toBe(false);
    expect(root.style.colorScheme).toBe('light');
    on.afterprint();
    expect([...cls]).toEqual(['dark']);
    expect(root.style.colorScheme).toBe('dark');
  });

  it('açık görünümde bir şey değişmez', () => {
    const { on, cls } = setup();
    on.beforeprint();
    on.afterprint();
    expect(cls.size).toBe(0);
  });
});
