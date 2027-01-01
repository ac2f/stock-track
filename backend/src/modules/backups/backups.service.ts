import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { spawn } from 'node:child_process';
import { createReadStream, promises as fs } from 'node:fs';
import { randomUUID } from 'node:crypto';
import * as os from 'node:os';
import * as path from 'node:path';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import { CacheService } from '../../common/cache/cache.service';
import { trClockOf } from '../../common/utils/tr-day.util';
import { BackupConfig, DatabaseConfig } from '../../config/configuration';
import { fileStore, findFile, putFile } from '../../common/files/file-store';
import { appendFiles, shasInDump, splitDump } from './dump-files';
import { checkDump, sealDump, verifySql } from './dump-summary';
import { FileKeeperService, isPersistent } from './file-keeper.service';
import { CLEAR_SCHEMA_SQL, inspectDump } from './restore-plan.util';

export interface BackupFileInfo {
  name: string;
  size: number;
  createdAt: string;
}

export interface CreatedBackup {
  filePath: string;
  fileName: string;
  size: number;
  /** Kaydı olup dosyası bulunamayan görsel/ek sayısı (yedekte eksik kalır). */
  missingFiles: number;
}

export interface RestoreReport {
  restartNeeded: boolean;
  missingFiles: number;
  /** Görsellerin yerinde olduğu denetlenebildi mi. */
  filesChecked: boolean;
  /** Geri yükleme bitmeden sayılıp yedekle bire bir tutan tablo ve kayıt sayısı; tam yedek değilse null. */
  verified: { tables: number; rows: number } | null;
  /** Geri yüklemeden hemen önce alınan yedek (şu anki veriler); gerekmediyse null. */
  safetyBackup: string | null;
}

/** Geri yüklemeden önce alınan emniyet yedeklerinden kaçı durur. */
const KEEP_SAFETY = 3;
const SAFETY_PREFIX = 'pre-restore-';

/**
 * Veritabanı yedekleme/geri yükleme. `pg_dump` ile anlık .sql üretir, `psql` ile
 * geri yükler. Kimlik bilgileri ConfigService.database'den alınır (process.env'e
 * doğrudan erişilmez); parola PGPASSWORD ortam değişkeniyle alt sürece geçirilir.
 */
@Injectable()
export class BackupsService implements OnModuleInit {
  private readonly logger = new Logger(BackupsService.name);
  private readonly db: DatabaseConfig;
  private readonly cfg: BackupConfig;
  private restoring = false;

  constructor(
    configService: ConfigService,
    @Optional() private readonly cache?: CacheService,
    @Optional() private readonly files?: FileKeeperService,
  ) {
    this.db = configService.get<DatabaseConfig>('database')!;
    this.cfg = configService.get<BackupConfig>('backup')!;
  }

  async onModuleInit(): Promise<void> {
    if (await this.isDirPersistent().catch(() => true)) return;
    this.logger.warn('Yedek klasörü kalıcı bir birime bağlı değil: sunucudaki yedekler güncellemede silinir. docker-compose dosyasına "api_backups:/app/backups" satırını ekleyin.');
  }

  /** Yedek dizininin mutlak yolu (gerekirse oluşturur). */
  private async ensureDir(): Promise<string> {
    const dir = path.isAbsolute(this.cfg.dir)
      ? this.cfg.dir
      : path.join(process.cwd(), this.cfg.dir);
    await fs.mkdir(dir, { recursive: true });
    return dir;
  }

  private bin(name: 'pg_dump' | 'psql'): string {
    return this.cfg.binDir ? path.join(this.cfg.binDir, name) : name;
  }

  /** Türkiye saatiyle damgalı yedek dosya adı: stocktrack-YYYYMMDD-HHmmss.sql (sıkıştırılmışsa .sql.gz) */
  private stampedName(gz: boolean): string {
    const { day, time } = trClockOf(new Date());
    return `${this.db.database}-${day.replace(/-/g, '')}-${time.replace(/:/g, '')}.sql${gz ? '.gz' : ''}`;
  }

  /** Adı `stampedName` biçiminde olan, yani uygulamanın kendi aldığı gece yedeği mi? */
  private isNightly(name: string): boolean {
    return name.startsWith(`${this.db.database}-`) && /^\d{8}-\d{6}\.sql(\.gz)?$/.test(name.slice(this.db.database.length + 1));
  }

  /**
   * pg_dump ile anlık yedek üretir; dosya yolunu döner.
   * Dosya bitince baştan sona okunur; sonu eksikse yedek sayılmaz (bkz. dump-summary).
   * @param toDir true → yapılandırılan yedek dizinine (kalıcı, gzip ile sıkıştırılmış .sql.gz),
   *              false → geçici dizine (düz .sql).
   */
  async createBackup(toDir = true, prefix = ''): Promise<CreatedBackup> {
    let missingFiles = 0;
    const dir = toDir ? await this.ensureDir() : os.tmpdir();
    const fileName = prefix + this.stampedName(toDir);
    // Bitene dek başka adla yazılır: disk dolar ya da süreç kesilirse yarım dosya yedek sanılmasın.
    // Geçici dizinde ad benzersizdir: aynı saniyedeki iki indirme birbirinin dosyasını silmesin.
    const unique = `${fileName}.${randomUUID()}`;
    const partial = path.join(dir, `${unique}.partial`);
    const filePath = path.join(dir, toDir ? fileName : unique);

    try {
      await this.run(this.bin('pg_dump'), [
        '-h',
        this.db.host,
        '-p',
        String(this.db.port),
        '-U',
        this.db.username,
        '-d',
        this.db.database,
        '--no-owner',
        '--no-privileges',
        // --clean/--if-exists → yedek, geri yüklenirken mevcut nesneleri önce
        // güvenle DROP eder; böylece dolu bir veritabanına da geri yüklenebilir
        // ("relation already exists" hatası olmadan).
        '--clean',
        '--if-exists',
        ...(toDir ? ['-Z', '6'] : []),
        '-f',
        partial,
      ]);
      await sealDump(partial, toDir);
      // İndirilen yedek tek başına yeter: klasördeki görseller de içine konur.
      if (!toDir) missingFiles = await appendFiles(partial, await shasInDump(partial), findFile);
      await fs.rename(partial, filePath);
    } catch (err) {
      await fs.unlink(partial).catch(() => undefined);
      throw err;
    }

    // Gece yedeğinin görselleri yanındaki `dosyalar` klasörüne kopyalanır; değişmeyen dosya yeniden kopyalanmaz.
    if (toDir && this.files) missingFiles = await this.files.attachToBackup(filePath);
    if (missingFiles) this.logger.warn(`Yedekte ${missingFiles} görselin dosyası eksik.`);
    const stat = await fs.stat(filePath);
    if (toDir && this.cfg.keep > 0) {
      await this.pruneOld(dir);
    }
    return { filePath, fileName, size: stat.size, missingFiles };
  }

  /** İndirilebilir yedek: geçici dosya üretir, akış + temizlik için yol döner. */
  async createDownloadable(): Promise<{
    stream: ReturnType<typeof createReadStream>;
    fileName: string;
    size: number;
    cleanup: () => void;
  }> {
    const created = await this.createBackup(false);
    const stream = createReadStream(created.filePath);
    // Akış bittiğinde geçici dosyayı sil (best-effort).
    const cleanup = () => {
      fs.unlink(created.filePath).catch(() => undefined);
    };
    stream.once('close', cleanup);
    stream.once('error', cleanup);
    return {
      stream,
      fileName: created.fileName,
      size: created.size,
      cleanup,
    };
  }

  /**
   * Yüklenen .sql ya da .sql.gz yedeğini psql ile UYGULAR (mevcut veriyi ÜZERİNE yazabilir).
   * Tek işlemdir: ilk hatada durur ve hiçbir şey uygulanmamış olur. İşlem kapanmadan bütün tablolar sayılır; yedektekinden
   * bir kayıt bile eksikse geri alınır. Öncesinde şu anki verinin yedeği alınır (`skipSafety` ile atlanır).
   * Yedek eski bir sürümdense `restartNeeded` döner (yeni sütunlar açılışta eklenir).
   */
  async restore(file: Buffer, skipSafety = false): Promise<RestoreReport> {
    if (this.restoring) throw new ConflictException('Başka bir geri yükleme sürüyor. Bitmesini bekleyin.');
    this.restoring = true;
    try {
      return await this.apply(file, skipSafety);
    } finally {
      this.restoring = false;
    }
  }

  /** Yedek klasöründeki bir yedeği geri yükler. */
  async restoreStored(name: string, skipSafety = false): Promise<RestoreReport> {
    if (!(await this.list()).some((f) => f.name === name)) throw new BadRequestException('Bu yedek sunucuda bulunamadı.');
    return this.restore(await fs.readFile(path.join(await this.ensureDir(), name)), skipSafety);
  }

  /** Yedek klasörü güncellemeden sonra da duruyor mu? */
  async isDirPersistent(): Promise<boolean> {
    return isPersistent(await this.ensureDir());
  }

  private async apply(file: Buffer, skipSafety: boolean): Promise<RestoreReport> {
    if (!file?.length) {
      throw new BadRequestException('Boş yedek dosyası.');
    }
    const dump = splitDump(await this.unpack(file));
    const { sql: buffer, counts, sealed, altered } = checkDump(dump.sql);
    // Basit içerik doğrulaması — düz metin SQL beklenir.
    const head = buffer.subarray(0, 4096).toString('utf8');
    if (!/(CREATE|INSERT|COPY|SET|--|ALTER|DROP)/i.test(head)) {
      throw new BadRequestException(
        'Geçersiz yedek dosyası (SQL içeriği bulunamadı).',
      );
    }
    const { truncated, full } = inspectDump(buffer);
    if (truncated || dump.truncated) {
      throw new BadRequestException(
        'Yedek dosyası eksik: yarıda kesilmiş (indirme ya da kopyalama tamamlanmamış). Veritabanı değişmedi; dosyayı yeniden indirip deneyin.',
      );
    }
    if (altered) {
      throw new BadRequestException(
        'Yedek dosyası bozulmuş: içeriği, alındığı andaki parmak izine uymuyor. Veritabanı değişmedi; dosyayı yeniden indirin ya da başka bir yedek seçin.',
      );
    }
    const before = await this.columns();
    const safetyBackup = full && before.length && !skipSafety ? await this.safetyBackup() : null;
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'restore-'));
    const tmp = path.join(tmpDir, 'yedek.sql');
    const clear = path.join(tmpDir, 'temizle.sql');
    const verify = path.join(tmpDir, 'denetle.sql');
    const tables = full ? counts.tables : {};
    try {
      // Dosyalar önce yazılır: geri yükleme olmazsa fazladan dosya zararsızdır.
      const store = fileStore();
      if (store) for (const f of dump.files()) await putFile(store.dir, f.sha, f.data);
      await fs.writeFile(tmp, buffer);
      await fs.writeFile(clear, full ? `SET client_min_messages = warning;\n${CLEAR_SCHEMA_SQL}` : '');
      if (full) await fs.writeFile(verify, verifySql(tables));
      await this.run(this.bin('psql'), [
        '-h',
        this.db.host,
        '-p',
        String(this.db.port),
        '-U',
        this.db.username,
        '-d',
        this.db.database,
        '-X',
        '-q',
        '--single-transaction',
        '-v',
        'ON_ERROR_STOP=1',
        '-f',
        clear,
        '-f',
        tmp,
        ...(full ? ['-f', verify] : []),
      ]);
    } catch (err) {
      // Veri değişmedi: az önceki yedek gereksiz; kalırsa arka arkaya denemeler eski emniyet yedeklerini iterdi.
      if (safetyBackup) await this.removeStored(safetyBackup);
      throw new InternalServerErrorException(`Geri yükleme yapılamadı. Veritabanı değişmedi. ${(err as Error).message}`);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    }
    // Önbellekte geri yüklemeden önceki yanıtlar kalmasın.
    await this.cache?.flushAll().catch(() => undefined);
    const after = new Set(await this.columns());
    const missing = await this.settleFiles();
    const safeties = (await fs.readdir(await this.ensureDir())).filter((n) => n.startsWith(SAFETY_PREFIX) && n.endsWith('.sql.gz')).sort();
    for (const n of safeties.slice(0, -KEEP_SAFETY)) await this.removeStored(n);
    const verified = full ? { tables: Object.keys(tables).length, rows: Object.values(tables).reduce((a, n) => a + n, 0) } : null;
    this.logger.log(`Geri yükleme bitti${verified ? `: ${verified.tables} tablo, ${verified.rows} kayıt doğrulandı` : ''}${sealed ? '' : ' (özetsiz eski yedek)'}.`);
    return { restartNeeded: before.some((c) => !after.has(c)), missingFiles: missing ?? 0, filesChecked: missing !== null, verified, safetyBackup };
  }

  private async removeStored(name: string): Promise<void> {
    const file = path.join(await this.ensureDir(), name);
    await fs.unlink(file).then(() => FileKeeperService.forget(file), () => undefined);
  }

  /** Geri yüklemeden önce şu anki verinin yedeği; alınamazsa geri yükleme başlamaz. */
  private async safetyBackup(): Promise<string> {
    try {
      return (await this.createBackup(true, SAFETY_PREFIX)).fileName;
    } catch (err) {
      throw new ConflictException({
        message: `Geri yüklemeden önce şu anki verilerin yedeği alınamadı; veritabanı değişmedi. ${(err as Error).message}`,
        safetyFailed: true,
      });
    }
  }

  /** Geri yüklenen kayıtların görselleri yerinde mi? Bulunamayanların sayısını, denetlenemezse null döner. */
  private async settleFiles(): Promise<number | null> {
    if (!this.files) return 0;
    try {
      if (!fileStore()?.writable) await this.files.moveIn();
      let missing = 0;
      for (const sha of await this.files.liveShas()) if (!(await findFile(sha))) missing++;
      return missing;
    } catch (err) {
      this.logger.error(`Geri yüklenen görseller denetlenemedi: ${(err as Error).message}`);
      return null;
    }
  }

  /** Sıkıştırılmış (.gz) yedeği açar; düz dosyayı olduğu gibi döner. Biçim adından değil içeriğinden anlaşılır. */
  private async unpack(file: Buffer): Promise<Buffer> {
    if (file[0] !== 0x1f || file[1] !== 0x8b) return file;
    try {
      return await promisify(gunzip)(file);
    } catch (err) {
      this.logger.warn(`Sıkıştırılmış yedek açılamadı: ${(err as Error).message}`);
      throw new BadRequestException(
        'Sıkıştırılmış yedek açılamadı: dosya yarıda kesilmiş ya da bozuk. Veritabanı değişmedi; dosyayı yeniden alıp deneyin.',
      );
    }
  }

  /** Veritabanındaki `tablo.sütun` adları; okunamazsa boş. */
  private async columns(): Promise<string[]> {
    const args = ['-h', this.db.host, '-p', String(this.db.port), '-U', this.db.username, '-d', this.db.database];
    const sql = "SELECT table_name || '.' || column_name FROM information_schema.columns WHERE table_schema = 'public'";
    const out = await this.run(this.bin('psql'), [...args, '-X', '-At', '-c', sql]).catch(() => '');
    return out.split('\n').filter(Boolean);
  }

  /** Diskteki kalıcı yedekleri (yeni→eski) listeler. */
  async list(): Promise<BackupFileInfo[]> {
    const dir = await this.ensureDir();
    const names = await fs.readdir(dir);
    const files: BackupFileInfo[] = [];
    for (const name of names) {
      if (!/\.sql(\.gz)?$/.test(name)) continue;
      const stat = await fs.stat(path.join(dir, name));
      files.push({
        name,
        size: stat.size,
        createdAt: stat.mtime.toISOString(),
      });
    }
    files.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.name.localeCompare(a.name));
    return files;
  }

  /**
   * Yedek klasöründeki .sql ve .sql.gz dosyalarını temizler (bakım ekranı).
   * `keep` kadar en yeni dosya korunur; 0 verilirse hepsi silinir.
   * Silinen dosya sayısını ve kazanılan alanı döner.
   */
  async cleanup(keep: number): Promise<{ deleted: number; freedBytes: number }> {
    const dir = await this.ensureDir();
    // Eskiden yeniye, dosyanın zamanına göre (ada göre sıralama yükseltme öncesi yedeği en eski sayardı).
    const names = (await this.list()).map((f) => f.name).reverse();
    const removable = keep > 0 ? names.slice(0, Math.max(0, names.length - keep)) : names;

    let freedBytes = 0;
    let deleted = 0;
    for (const name of removable) {
      const file = path.join(dir, name);
      try {
        const stat = await fs.stat(file);
        await fs.unlink(file);
        await FileKeeperService.forget(file);
        freedBytes += stat.size;
        deleted += 1;
      } catch {
        // Dosya bu arada silinmiş olabilir → atla.
      }
    }
    return { deleted, freedBytes };
  }

  /** Yedek klasörünün özeti (dosya sayısı + toplam boyut). */
  async usage(): Promise<{ files: number; totalBytes: number }> {
    const list = await this.list();
    return {
      files: list.length,
      totalBytes: list.reduce((sum, f) => sum + f.size, 0),
    };
  }

  /** `keep` sayısını aşan en eski gece yedeklerini siler; yükseltme öncesi yedeğe ve elle konan dosyalara dokunmaz. */
  private async pruneOld(dir: string): Promise<void> {
    const names = (await fs.readdir(dir))
      .filter((n) => this.isNightly(n))
      .sort();
    const excess = names.length - this.cfg.keep;
    for (let i = 0; i < excess; i++) {
      await fs.unlink(path.join(dir, names[i])).then(() => FileKeeperService.forget(path.join(dir, names[i])), () => undefined);
    }
  }

  /** Alt süreci PGPASSWORD ile çalıştırır, yazdığını döner; çıkış kodu 0 değilse hata fırlatır. */
  private run(command: string, args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = spawn(command, args, {
        env: { ...process.env, PGPASSWORD: this.db.password },
      });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (d) => {
        stdout += d.toString();
      });
      child.stderr.on('data', (d) => {
        stderr += d.toString();
      });
      child.on('error', (err) => {
        this.logger.error(`${command} başlatılamadı: ${err.message}`);
        reject(
          new InternalServerErrorException(
            `Yedekleme aracı çalıştırılamadı (${command}). ` +
              'PostgreSQL istemci araçları (pg_dump/psql) kurulu mu?',
          ),
        );
      });
      child.on('close', (code) => {
        if (code === 0) {
          resolve(stdout);
        } else {
          this.logger.error(`${command} kodu ${code}: ${stderr.trim()}`);
          reject(
            new InternalServerErrorException(
              `Yedekleme işlemi başarısız (kod ${code}): ${stderr.trim().slice(0, 500)}`,
            ),
          );
        }
      });
    });
  }
}
