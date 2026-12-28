import { promises as fs } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { gzipSync } from 'node:zlib';
import { pointerTo, sha256 } from '../../common/files/file-store';
import { appendFiles, shasInDump, splitDump } from './dump-files';
import { isPersistent } from './file-keeper.service';

describe('yedekteki görseller', () => {
  let dir: string;
  const files = [Buffer.from('bir'), Buffer.from([0, 10, 13, 255, 92])];
  const shas = files.map(sha256);
  const sql = `--\n-- PostgreSQL database dump\n--\nCOPY x;\n${'a'.repeat((1 << 20) - 60)}\\\\x${pointerTo(shas[0]).toString('hex')}\n\\\\x${pointerTo(shas[1]).toString('hex')}\n-- PostgreSQL database dump complete\n`;
  beforeEach(async () => (dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dump-'))));
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  it('düz ve sıkıştırılmış yedekte, parça sınırına denk gelse de bulunur', async () => {
    await fs.writeFile(path.join(dir, 'a.sql'), sql);
    await fs.writeFile(path.join(dir, 'a.sql.gz'), gzipSync(sql));
    for (const n of ['a.sql', 'a.sql.gz']) expect([...(await shasInDump(path.join(dir, n)))]).toEqual(shas);
  });

  it('indirilen yedeğe eklenir ve aynen geri ayrılır; eksik dosya sayılır', async () => {
    const f = path.join(dir, 'a.sql');
    await fs.writeFile(f, sql);
    const missing = await appendFiles(f, [...shas, 'f'.repeat(64)], async (s) => files[shas.indexOf(s)] ?? null);
    expect(missing).toBe(1);
    const out = splitDump(await fs.readFile(f));
    expect(out.truncated).toBe(false);
    expect(out.sql.toString().trimEnd()).toBe(sql.trimEnd());
    expect([...out.files()].map((x) => x.data)).toEqual(files);
  });

  it('dosya bölümü yarıda kesilmiş yedek anlaşılır', async () => {
    const f = path.join(dir, 'a.sql');
    await fs.writeFile(f, sql);
    await appendFiles(f, shas, async (s) => files[shas.indexOf(s)]);
    const whole = await fs.readFile(f);
    expect(splitDump(whole.subarray(0, whole.length - 20)).truncated).toBe(true);
    expect(splitDump(Buffer.from(sql)).truncated).toBe(false);
  });

  it('konteynerde yalnız bağlanmış birimin klasörü kalıcı sayılır', () => {
    const info = ['1 0 0:1 / / rw - overlay', '2 1 0:2 /v /app/backups rw - ext4', '3 1 0:3 / /proc rw - proc'].join('\n');
    expect(isPersistent('/app/files', true, info)).toBe(false);
    expect(isPersistent('/app/files', true, `${info}\n4 1 0:4 /f /app/files rw - ext4`)).toBe(true);
    expect(isPersistent('/app/backups/x', true, info)).toBe(true);
    expect(isPersistent('/app/files', false, info)).toBe(true);
  });
});
