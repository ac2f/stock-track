import { promises as fs } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { gzipSync } from 'node:zlib';
import { BackupsService } from './backups.service';

/**
 * Bakım ekranındaki "eski yedekleri sil": en yeni `keep` dosya korunur,
 * keep=0 klasörü tamamen boşaltır. Veritabanına dokunmaz.
 */
describe('BackupsService — yedek dosyası temizliği', () => {
  let dir: string;
  let service: BackupsService;

  /** Dosya adları zaman damgalı → alfabetik sıra kronolojik sıradır. */
  const NAMES = [
    'yedek-2026-08-01.sql',
    'yedek-2026-08-02.sql',
    'yedek-2026-08-03.sql',
    'yedek-2026-08-04.sql',
  ];

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'backups-'));
    for (const name of NAMES) {
      await fs.writeFile(path.join(dir, name), 'SELECT 1;'.repeat(10));
    }
    // İlgisiz dosya: silinmemeli.
    await fs.writeFile(path.join(dir, 'okuma.txt'), 'x');

    const config = {
      get: jest.fn((key: string) =>
        key === 'backup' ? { dir, keep: 14 } : { host: 'h' },
      ),
    };
    service = new BackupsService(config as never);
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  const remaining = async () => (await fs.readdir(dir)).sort();

  it('en yeni `keep` dosyayı korur, eskileri siler', async () => {
    const result = await service.cleanup(2);

    expect(result.deleted).toBe(2);
    expect(result.freedBytes).toBeGreaterThan(0);
    expect(await remaining()).toEqual([
      'okuma.txt',
      'yedek-2026-08-03.sql',
      'yedek-2026-08-04.sql',
    ]);
  });

  it('keep=0 ile tüm yedekleri siler', async () => {
    const result = await service.cleanup(0);

    expect(result.deleted).toBe(4);
    // .sql olmayan dosyaya dokunmaz.
    expect(await remaining()).toEqual(['okuma.txt']);
  });

  it('korunacak sayı dosya sayısından fazlaysa hiçbir şey silmez', async () => {
    const result = await service.cleanup(10);

    expect(result.deleted).toBe(0);
    expect(await remaining()).toHaveLength(5);
  });

  it('disk kullanımını raporlar', async () => {
    const usage = await service.usage();

    expect(usage.files).toBe(4);
    expect(usage.totalBytes).toBeGreaterThan(0);
  });
});

/** Sahte pg_dump/psql: çağrıldığı argümanları yazar, istenen çıkış koduyla biter. */
describe('BackupsService: yedek alma ve geri yükleme', () => {
  let dir: string;
  let bin: string;
  let service: BackupsService;
  const flushAll = jest.fn(async () => 0);

  const tool = (name: string, body: string) => fs.writeFile(path.join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  const setup = (keep = 14) => {
    const config = {
      get: jest.fn((key: string) =>
        key === 'backup' ? { dir, keep, binDir: bin } : { host: 'h', port: 1, username: 'u', password: 'p', database: 'dukkan' },
      ),
    };
    service = new BackupsService(config as never, { flushAll } as never);
  };
  const LAST = 'for a; do f="$a"; done';
  const DUMP = `t='-- PostgreSQL database dump complete'; case " $* " in *" -Z "*) echo "$t" | gzip > "$f";; *) echo "$t" > "$f";; esac`;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'backups-'));
    bin = await fs.mkdtemp(path.join(os.tmpdir(), 'bin-'));
    flushAll.mockClear();
    setup();
  });
  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
    await fs.rm(bin, { recursive: true, force: true });
  });

  it('yarıda kalan yedek (disk doldu) klasörde yedek gibi durmaz', async () => {
    await tool('pg_dump', `${LAST}; echo yarim > "$f"; echo "No space left" >&2; exit 1`);
    await expect(service.createBackup(true)).rejects.toThrow('No space left');
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it('eskileri ayıklarken yalnız gece yedekleri sayılır: yükseltme öncesi yedek ve elle konan dosya kalır', async () => {
    setup(2);
    const kalan = ['pre-upgrade-dukkan-20261226-120000.sql', 'elle-aldigim.sql'];
    for (const n of [...kalan, 'dukkan-20261224-030000.sql', 'dukkan-20261225-030000.sql']) await fs.writeFile(path.join(dir, n), 'x');
    await tool('pg_dump', `${LAST}; ${DUMP}`);
    const made = await service.createBackup(true);
    expect((await fs.readdir(dir)).sort()).toEqual([...kalan, 'dukkan-20261225-030000.sql', made.fileName].sort());
  });

  it('elle temizlik en yeni dosyaları ada göre değil zamana göre korur', async () => {
    const at = async (n: string, day: string) => {
      await fs.writeFile(path.join(dir, n), 'x');
      await fs.utimes(path.join(dir, n), new Date(day), new Date(day));
    };
    await at('pre-upgrade-dukkan-20261226-120000.sql', '2026-12-26');
    await at('dukkan-20261224-030000.sql', '2026-12-24');
    await at('dukkan-20261225-030000.sql', '2026-12-25');
    await service.cleanup(1);
    expect(await fs.readdir(dir)).toEqual(['pre-upgrade-dukkan-20261226-120000.sql']);
  });

  it('kesik yedek veritabanına hiç dokunmadan reddedilir', async () => {
    const log = path.join(dir, 'psql.log');
    await tool('psql', `echo cagrildi >> ${log}`);
    await expect(service.restore(Buffer.from('-- PostgreSQL database dump\nDROP TABLE x;\n'))).rejects.toThrow(/yarıda kesilmiş/);
    await expect(fs.readFile(log)).rejects.toThrow();
    expect(flushAll).not.toHaveBeenCalled();
  });

  it('geri yükleme tek işlemdir (hata olursa hiçbiri uygulanmaz); bitince önbellek boşaltılır', async () => {
    const log = path.join(dir, 'psql.log');
    await tool('psql', `echo "$@" >> ${log}`);
    await service.restore(Buffer.from('INSERT INTO customers VALUES (1);'));
    const uygula = (await fs.readFile(log, 'utf8')).split('\n').filter((l) => l.includes(' -f '));
    expect(uygula).toHaveLength(1);
    expect(uygula[0]).toContain('--single-transaction');
    expect(uygula[0]).toContain('ON_ERROR_STOP=1');
    expect(flushAll).toHaveBeenCalledTimes(1);
  });

  it('başarısız geri yükleme verinin değişmediğini söyler', async () => {
    await tool('psql', 'echo "ERROR: bozuk" >&2; exit 3');
    await expect(service.restore(Buffer.from('INSERT INTO customers VALUES (1);'))).rejects.toThrow(/Veritabanı değişmedi/);
  });

  it('yedekte olmayan sütun varsa yeniden başlatma gerektiğini söyler', async () => {
    const say = path.join(dir, 'say');
    await tool('psql', `case "$*" in *information_schema*) if [ -f ${say} ]; then echo users.id; else touch ${say}; printf 'users.id\\nusers.yeni\\n'; fi;; esac`);
    await expect(service.restore(Buffer.from('INSERT INTO customers VALUES (1);'))).resolves.toMatchObject({ restartNeeded: true, missingFiles: 0 });
  });

  it('gece yedeği sıkıştırılır; eski sıkıştırılmamış gece yedekleri de sayılır, listelenir ve ayıklanır', async () => {
    setup(2);
    for (const n of ['dukkan-20261224-030000.sql', 'dukkan-20261225-030000.sql.gz']) await fs.writeFile(path.join(dir, n), 'x');
    const log = path.join(bin, 'log');
    await tool('pg_dump', `echo "$@" > ${log}; ${LAST}; ${DUMP}`);
    const made = await service.createBackup(true);
    expect(made.fileName).toMatch(/^dukkan-\d{8}-\d{6}\.sql\.gz$/);
    expect(await fs.readFile(log, 'utf8')).toContain('-Z 6');
    expect((await service.list()).map((f) => f.name).sort()).toEqual(['dukkan-20261225-030000.sql.gz', made.fileName].sort());
  });

  it('indirilen ve Telegram\'a giden yedek düz .sql kalır', async () => {
    const log = path.join(bin, 'log');
    await tool('pg_dump', `echo "$@" > ${log}; ${LAST}; ${DUMP}`);
    const made = await service.createBackup(false);
    await fs.unlink(made.filePath);
    expect(made.fileName).toMatch(/\d\.sql$/);
    expect(await fs.readFile(log, 'utf8')).not.toContain('-Z');
  });

  it('sıkıştırılmış yedek açılıp aynı içerikle uygulanır', async () => {
    const got = path.join(bin, 'gelen');
    await tool('psql', `case "$*" in *information_schema*) ;; *) ${LAST}; cp "$f" ${got};; esac`);
    const sql = "INSERT INTO customers VALUES ('Işık Çelik');\n".repeat(500);
    await service.restore(gzipSync(sql));
    expect(await fs.readFile(got, 'utf8')).toBe(sql);
  });

  it('yarıda kesilmiş sıkıştırılmış yedek veritabanına dokunmadan reddedilir', async () => {
    const log = path.join(bin, 'log');
    await tool('psql', `echo cagrildi >> ${log}`);
    const gz = gzipSync('INSERT INTO customers VALUES (1);\n'.repeat(500));
    await expect(service.restore(gz.subarray(0, gz.length - 20))).rejects.toThrow(/yarıda kesilmiş ya da bozuk/);
    await expect(fs.readFile(log)).rejects.toThrow();
  });

  it('sonu gelmemiş döküm, pg_dump hata vermese de yedek sayılmaz', async () => {
    await tool('pg_dump', `${LAST}; echo yarim > "$f"`);
    await expect(service.createBackup(false)).rejects.toThrow('sonu eksik');
  });

  it('sunucudaki yedek yalnız listedeki adla geri yüklenir', async () => {
    await expect(service.restoreStored('../../etc/passwd')).rejects.toThrow('bulunamadı');
  });

  const full = ['users', 'customers', 'material_plates'].map((t) => `CREATE TABLE public.${t} (id int);\nCOPY public.${t} (id) FROM stdin;\n1\n2\n\\.\n`).join('');
  const dump = Buffer.from(`-- PostgreSQL database dump\n${full}-- PostgreSQL database dump complete\n`);

  it('tam yedekte önce şu anki veri yedeklenir, sayım aynı işlemin son adımıdır', async () => {
    const got = path.join(bin, 'son');
    await tool('pg_dump', `${LAST}; ${DUMP}`);
    await tool('psql', `case "$*" in *information_schema*) echo users.id;; *) ${LAST}; cp "$f" ${got};; esac`);
    const r = await service.restore(dump);
    expect(r).toMatchObject({ verified: { tables: 3, rows: 6 }, safetyBackup: expect.stringMatching(/^pre-restore-dukkan-/) });
    expect(await fs.readFile(got, 'utf8')).toMatch(/count\(\*\) INTO n FROM public\.customers;\s+IF n <> 2/);
    expect(await fs.readdir(dir)).toContain(r.safetyBackup);
  });

  it('şu anki veri yedeklenemezse geri yükleme başlamaz; istenirse atlanır', async () => {
    const log = path.join(bin, 'log');
    await tool('pg_dump', 'echo "disk dolu" >&2; exit 1');
    await tool('psql', `case "$*" in *information_schema*) echo users.id;; *) echo cagrildi >> ${log};; esac`);
    await expect(service.restore(dump)).rejects.toMatchObject({ response: { safetyFailed: true } });
    await expect(fs.readFile(log)).rejects.toThrow();
    await expect(service.restore(dump, true)).resolves.toMatchObject({ safetyBackup: null });
  });

  it('geri yükleme başarısızsa yeni emniyet yedeği silinir, eskiler durur', async () => {
    for (const n of [1, 2, 3]) await fs.writeFile(path.join(dir, `pre-restore-dukkan-2026010${n}-000000.sql.gz`), 'x');
    await tool('pg_dump', `${LAST}; ${DUMP}`);
    await tool('psql', `case "$*" in *information_schema*) echo users.id;; *) echo "ERROR: eksik" >&2; exit 3;; esac`);
    await expect(service.restore(dump)).rejects.toThrow(/değişmedi/);
    expect((await fs.readdir(dir)).filter((n) => n.startsWith('pre-restore-')).sort()).toEqual([1, 2, 3].map((n) => `pre-restore-dukkan-2026010${n}-000000.sql.gz`));
  });
});
