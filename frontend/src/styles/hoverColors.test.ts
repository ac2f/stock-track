import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Koyu temada üstüne gelince kaybolan yazı: açık temanın koyu grisi, koyu zeminde okunmaz. */
const css = readFileSync('src/styles/index.css', 'utf8');
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
    f.isDirectory() ? files(join(dir, f.name)) : f.name.endsWith('.tsx') ? [join(dir, f.name)] : [],
  );

describe('koyu temada üzerine gelme rengi', () => {
  it('kullanılan her koyu grinin koyu tema karşılığı var', () => {
    const used = new Set(files('src').flatMap((f) => readFileSync(f, 'utf8').match(/hover:text-slate-[6-9]00/g) ?? []));
    expect(used.size).toBeGreaterThan(0);
    const missing = [...used].filter((c) => !css.includes(`.${c.replace(':', '\\:')}`));
    expect(missing).toEqual([]);
  });
});
