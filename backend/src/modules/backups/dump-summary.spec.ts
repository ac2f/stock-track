import { promises as fs } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { checkDump, DumpScanner, sealDump, verifySql } from './dump-summary';

const SQL = '-- PostgreSQL database dump\nCOPY public.a (id, t) FROM stdin;\n1\tx\n2\tCOPY public.z (id) FROM stdin;\n\\.\n\nCOPY public."Büyük" (id) FROM stdin;\n\\.\n-- PostgreSQL database dump complete\n';

describe('yedek özeti', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ozet-'));
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  it('kayıtlar parça sınırından bağımsız sayılır', () => {
    for (const n of [1, 3, 7, 1000]) {
      const s = new DumpScanner();
      const b = Buffer.from(SQL);
      for (let i = 0; i < b.length; i += n) s.update(b.subarray(i, i + n));
      expect(s.result().tables).toEqual({ 'public.a': 2, 'public."Büyük"': 0 });
    }
  });

  it.each([false, true])('özet eklenir, SQL aynı kalır; sonradan eksilen kayıt yakalanır (gz: %s)', async (gz) => {
    const f = path.join(dir, 'y');
    await fs.writeFile(f, gz ? gzipSync(SQL) : SQL);
    await sealDump(f, gz);
    const raw = await fs.readFile(f);
    const text = gz ? gunzipSync(raw) : raw;
    expect(checkDump(text)).toMatchObject({ sealed: true, altered: false });
    expect(checkDump(text).sql.toString()).toBe(SQL);
    expect(checkDump(Buffer.from(text.toString().replace('1\tx\n', ''))).altered).toBe(true);
    expect(checkDump(text.subarray(0, text.length - 30)).altered).toBe(true);
  });

  it('özetsiz eski yedek kabul edilir, sayımı yine yapılır', () => {
    expect(checkDump(Buffer.from(SQL))).toMatchObject({ sealed: false, altered: false, counts: { tables: { 'public.a': 2 } } });
    expect(verifySql({ 'public.a': 2 })).toContain('IF n <> 2');
  });
});
