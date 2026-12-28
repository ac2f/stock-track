import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { existsSync, promises as fs, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { DataSource } from 'typeorm';
import {
  configureFileStore,
  FILE_COLUMNS,
  filePath,
  fileStore,
  findFile,
  keepFile,
  openFile,
  pointedSha,
  pointerSql,
  putFile,
} from '../../common/files/file-store';
import { BackupConfig } from '../../config/configuration';
import { shasInDump } from './dump-files';

/** Yedek klasöründe dosya kopyalarının durduğu yer. */
export const COPIES = 'dosyalar';
/** Yedeğin hangi dosyaları istediği (`<yedek>.dosyalar`): yedek durdukça dosyaları da durur. */
const LIST = '.dosyalar';
/** Bu kadar yeni dosyaya temizlik dokunmaz: yüklemesi hâlâ sürüyor olabilir. */
const YOUNG_MS = 2 * 86_400_000;

/**
 * `dir` konteyner yenilenince de duruyor mu? Konteynerde yalnız bağlanmış bir birimin içindeki klasör kalıcıdır; bağlanmamış
 * klasöre yazılan görsel ilk güncellemede silinirdi.
 */
export function isPersistent(dir: string, container = existsSync('/.dockerenv'), mountInfo?: string): boolean {
  if (!container) return true;
  const text = mountInfo ?? readFileSync('/proc/self/mountinfo', 'utf8');
  return text.split('\n').some((l) => {
    const mount = l.split(' ')[4];
    return !!mount && mount !== '/' && (dir === mount || dir.startsWith(`${mount}/`));
  });
}

/** Görsel ve ek klasörünün bakımı: açılış denetimi, eski kayıtların taşınması, yedek kopyaları ve temizlik. */
@Injectable()
export class FileKeeperService implements OnModuleInit {
  private readonly logger = new Logger(FileKeeperService.name);
  private readonly dir: string;
  private readonly backupDir: string;

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    config: ConfigService,
  ) {
    const abs = (d: string) => (path.isAbsolute(d) ? d : path.join(process.cwd(), d));
    const filesDir = config.get<string>('files.dir') ?? '';
    this.dir = filesDir ? abs(filesDir) : '';
    this.backupDir = abs(config.get<BackupConfig>('backup')!.dir);
  }

  async onModuleInit(): Promise<void> {
    // Klasör kapatılmış olsa da eskiden taşınmış dosyalar okunabilsin diye yer hep bilinir.
    const dir = this.dir || path.join(process.cwd(), 'files');
    const store = { dir, copyDir: path.join(this.backupDir, COPIES), writable: false, warn: (m: string) => this.logger.warn(m) };
    configureFileStore(store);
    const reason = await this.whyNot(dir);
    if (reason) this.logger.warn(`Görseller ve ekler veritabanında tutuluyor: ${reason}`);
    else store.writable = true;
  }

  /** Klasör neden kullanılamaz; kullanılabilirse null. */
  private async whyNot(dir: string): Promise<string | null> {
    if (!this.dir) return 'FILES_DIR boş.';
    if (!isPersistent(dir)) return `${dir} kalıcı bir birime bağlı değil (docker-compose: api_files).`;
    try {
      await fs.mkdir(dir, { recursive: true });
      const probe = path.join(dir, `.deneme-${process.pid}`);
      await fs.writeFile(probe, 'x');
      await fs.unlink(probe);
    } catch (err) {
      return `${dir} yazılabilir değil (${(err as Error).message}).`;
    }
    // Boş bir klasör bağlanmışsa (birim kaybolmuş, başka sunucu) üstüne yenisini kurup kaybı gizlemeyelim.
    const known = [...(await this.liveShas(200))];
    if (known.length) {
      const found = await Promise.all(known.map(async (s) => existsSync(filePath(dir, s)) || existsSync(filePath(path.join(this.backupDir, COPIES), s))));
      if (!found.some(Boolean)) {
        this.logger.error(`Kayıtlı görsellerin dosyaları ${dir} klasöründe yok. Dosya klasörünün bağlı olduğunu denetleyin.`);
        return 'kayıtlı dosyalar klasörde bulunamadı.';
      }
    }
    return null;
  }

  /** Kayıtların gösterdiği dosyalar. Eski sürümün yedeğinde olmayan tablo atlanır. */
  async liveShas(limit?: number): Promise<Set<string>> {
    const out = new Set<string>();
    for (const { table, column } of FILE_COLUMNS) {
      const [{ there }]: { there: boolean }[] = await this.ds.query(
        `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2) AS there`,
        [table, column],
      );
      if (!there) continue;
      const rows: { v: Buffer }[] = await this.ds.query(
        `SELECT "${column}" AS v FROM "${table}" WHERE "${column}" IS NOT NULL AND ${pointerSql(`"${column}"`)}${limit ? ` LIMIT ${limit}` : ''}`,
      );
      for (const r of rows) out.add(pointedSha(r.v)!);
    }
    return out;
  }

  /**
   * Veritabanında duran dosyaları klasöre taşır. Gece, o günün tam yedeği alındıktan SONRA çağrılır. Dosya klasöre ve yedek
   * kopyasına yazılıp geri okunmadan kaydı değişmez; yarıda kesilirse kalanı ertesi gece taşınır.
   */
  async moveOut(): Promise<number> {
    const store = fileStore();
    if (!store?.writable) return 0;
    const runner = this.ds.createQueryRunner();
    let moved = 0;
    try {
      const [{ ok }]: { ok: boolean }[] = await runner.query(`SELECT pg_try_advisory_lock(hashtext('stocktrack.files')) AS ok`);
      if (!ok) return 0;
      try {
        for (const { table, column } of FILE_COLUMNS) {
          let after: string | null = null;
          let here = 0;
          for (;;) {
            const rows: { id: string; v: Buffer }[] = await runner.query(
              `SELECT id, "${column}" AS v FROM "${table}"
                WHERE ($1::uuid IS NULL OR id > $1::uuid) AND octet_length("${column}") > 0 AND NOT ${pointerSql(`"${column}"`)}
                ORDER BY id LIMIT 1`,
              [after],
            );
            if (!rows.length) break;
            const { id, v } = rows[0];
            after = id;
            const pointer = await keepFile(v);
            const sha = pointedSha(pointer);
            // Klasöre yazılamadı (disk dolu …): kalanı da denenmez, kayıtlar olduğu gibi kalır.
            if (!sha) return moved;
            await putFile(store.copyDir, sha, v);
            if (!(await openFile(pointer)).equals(v)) throw new Error('Yazılan dosya geri okunamadı.');
            // (bu sırada görsel değiştirilmişse dokunulmaz)
            await runner.query(`UPDATE "${table}" SET "${column}" = $2 WHERE id = $1 AND md5("${column}") = md5($3::bytea)`, [id, pointer, v]);
            here++;
          }
          if (here) await runner.query(`VACUUM "${table}"`).catch((e: Error) => this.logger.warn(`VACUUM ${table}: ${e.message}`));
          moved += here;
        }
      } finally {
        await runner.query(`SELECT pg_advisory_unlock(hashtext('stocktrack.files'))`).catch(() => undefined);
      }
    } finally {
      await runner.release();
    }
    if (moved) this.logger.log(`${moved} görsel/ek veritabanından dosya klasörüne taşındı.`);
    return moved;
  }

  /** Klasör kullanılamıyorken geri yüklenen yedekteki dosyaları veritabanına koyar. */
  async moveIn(): Promise<void> {
    for (const { table, column } of FILE_COLUMNS) {
      const rows: { id: string; v: Buffer }[] = await this.ds
        .query(`SELECT id, "${column}" AS v FROM "${table}" WHERE "${column}" IS NOT NULL AND ${pointerSql(`"${column}"`)}`)
        .catch(() => []);
      for (const r of rows) {
        const data = await findFile(pointedSha(r.v)!);
        if (data) await this.ds.query(`UPDATE "${table}" SET "${column}" = $2 WHERE id = $1`, [r.id, data]);
      }
    }
  }

  /** Yedeğin istediği dosyaları yedek klasörüne kopyalar (duranlar yeniden kopyalanmaz); bulunamayanların sayısını döner. */
  async attachToBackup(backup: string): Promise<number> {
    const shas = await this.listFor(backup);
    const copies = path.join(this.backupDir, COPIES);
    let missing = 0;
    for (const sha of shas) {
      if (existsSync(filePath(copies, sha))) continue;
      const data = await findFile(sha);
      if (data) await putFile(copies, sha, data);
      else missing++;
    }
    return missing;
  }

  /** Yedeğin dosya listesi; yoksa (yükseltme öncesi yedek, elle konan dosya) yedekten çıkarılıp yanına yazılır. */
  private async listFor(backup: string): Promise<Set<string>> {
    const saved = await fs.readFile(backup + LIST, 'utf8').catch(() => null);
    if (saved != null) return new Set(saved.split('\n').filter(Boolean));
    const shas = await shasInDump(backup);
    await fs.writeFile(`${backup}${LIST}.partial`, [...shas].join('\n'));
    await fs.rename(`${backup}${LIST}.partial`, backup + LIST);
    return shas;
  }

  /** Silinen yedeğin dosya listesini de siler. */
  static async forget(backup: string): Promise<void> {
    await fs.unlink(backup + LIST).catch(() => undefined);
  }

  /** Hiçbir kaydın ve duran hiçbir yedeğin istemediği dosyaları siler. Bir yedek okunamazsa hiçbir şey silinmez. */
  async clean(): Promise<number> {
    const store = fileStore();
    if (!store?.writable) return 0;
    const needed = await this.liveShas();
    for (const name of await fs.readdir(this.backupDir)) {
      if (/\.sql(\.gz)?$/.test(name)) for (const sha of await this.listFor(path.join(this.backupDir, name))) needed.add(sha);
    }
    let deleted = 0;
    for (const root of [store.dir, store.copyDir]) {
      for (const sub of await fs.readdir(root).catch(() => [] as string[])) {
        if (!/^[0-9a-f]{2}$/.test(sub)) continue;
        for (const name of await fs.readdir(path.join(root, sub))) {
          // Yalnız kendi yazdığımız adlar (yarım kalanlar dahil).
          if (!/^[0-9a-f]{64}(\.[0-9a-f-]+\.partial)?$/.test(name) || needed.has(name)) continue;
          const file = path.join(root, sub, name);
          const stat = await fs.stat(file).catch(() => null);
          if (!stat || Date.now() - stat.mtimeMs < YOUNG_MS) continue;
          await fs.unlink(file).then(() => deleted++, () => undefined);
        }
      }
    }
    return deleted;
  }
}
