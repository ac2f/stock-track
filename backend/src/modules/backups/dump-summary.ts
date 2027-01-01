import { createHash } from 'node:crypto';
import { createReadStream, promises as fs } from 'node:fs';
import type { Readable } from 'node:stream';
import { createGunzip, gzipSync } from 'node:zlib';

/**
 * Yedeğin özeti: SQL'in parmak izi ve tablo başına kayıt sayısı. Yedek alınırken SQL'in sonuna açıklama satırı olarak
 * yazılır (`psql` yok sayar); geri yüklerken dosyanın değişmediği ve kayıtların tamamının geldiği bununla denetlenir.
 */
const MARK = '\n-- STOCKTRACK OZET ';
/** COPY başlığındaki tablo adını tanımak için satır başından tutulan en uzun parça. */
const HEAD = 300;
const COPY = /^COPY ((?:"[^"]+"|\w+)\.(?:"[^"]+"|\w+)) \(/;

export interface DumpCounts {
  sha: string;
  /** `public.tablo` → kayıt sayısı (yalnız COPY ile yazılmış tablolar). */
  tables: Record<string, number>;
}

/** Dökümü parça parça okur; tek satırı onlarca MB olan (görselli) yedekte de satırı bellekte biriktirmez. */
export class DumpScanner {
  private readonly hash = createHash('sha256');
  private readonly tables: Record<string, number> = {};
  private table: string | null = null;
  private head = Buffer.alloc(0);

  update(chunk: Buffer): this {
    this.hash.update(chunk);
    for (let from = 0; from < chunk.length; ) {
      const nl = chunk.indexOf(10, from);
      const to = nl < 0 ? chunk.length : nl;
      if (this.head.length < HEAD) this.head = Buffer.concat([this.head, chunk.subarray(from, Math.min(to, from + HEAD - this.head.length))]);
      if (nl < 0) break;
      this.line(this.head);
      this.head = Buffer.alloc(0);
      from = nl + 1;
    }
    return this;
  }

  private line(head: Buffer): void {
    if (this.table) {
      if (head.length === 2 && head[0] === 0x5c && head[1] === 0x2e) this.table = null; // "\."
      else this.tables[this.table]++;
      return;
    }
    if (head[0] !== 0x43) return; // "C"
    const name = COPY.exec(head.toString('utf8'))?.[1];
    if (!name) return;
    this.table = name;
    this.tables[name] ??= 0;
  }

  result(): DumpCounts {
    return { sha: this.hash.digest('hex'), tables: this.tables };
  }
}

/** Alınan yedeği baştan sona okur: sonu gelmemişse hata verir, tamamsa özetini dosyanın sonuna ekleyip diske indirir. */
export async function sealDump(file: string, gz: boolean): Promise<DumpCounts> {
  const raw = createReadStream(file, { highWaterMark: 1 << 20 });
  const stream: Readable = gz ? raw.pipe(createGunzip()) : raw;
  raw.on('error', (e) => stream.destroy(e));
  const scan = new DumpScanner();
  let tail = Buffer.alloc(0);
  for await (const chunk of stream) {
    scan.update(chunk as Buffer);
    tail = Buffer.concat([tail, chunk as Buffer]).subarray(-4096);
  }
  if (!tail.includes('PostgreSQL database dump complete')) throw new Error('Yedek tamamlanmadı: dosyanın sonu eksik.');
  const counts = scan.result();
  const text = Buffer.from(`${MARK}${JSON.stringify({ v: 1, ...counts })}\n`);
  const h = await fs.open(file, 'a');
  try {
    // Art arda gzip parçaları tek dosya gibi açılır (gunzip, psql ve Node).
    await h.write(gz ? gzipSync(text) : text);
    await h.sync();
  } finally {
    await h.close();
  }
  return counts;
}

export interface CheckedDump {
  /** Özeti çıkarılmış SQL. */
  sql: Buffer;
  /** Dosyadaki SQL'den sayılan kayıtlar. */
  counts: DumpCounts;
  /** Yedekte özet var mı (eski sürümlerin yedeğinde yoktur). */
  sealed: boolean;
  /** Özet var ama içerik ona uymuyor: dosya alındıktan sonra bozulmuş ya da değiştirilmiş. */
  altered: boolean;
}

export function checkDump(dump: Buffer): CheckedDump {
  const at = dump.lastIndexOf(MARK);
  const sql = at < 0 ? dump : dump.subarray(0, at);
  const counts = new DumpScanner().update(sql).result();
  if (at < 0) return { sql, counts, sealed: false, altered: false };
  let sha = '';
  try {
    sha = (JSON.parse(dump.subarray(at + MARK.length).toString('utf8')) as DumpCounts).sha;
  } catch {
    // Yarım kalmış özet satırı: içerik doğrulanamaz.
  }
  return { sql, counts, sealed: true, altered: sha !== counts.sha };
}

/**
 * Geri yükleme işleminin SON adımı: her tabloyu sayar, yedektekinden farklıysa hata verir; aynı işlemde olduğu için
 * bütün geri yükleme geri alınır.
 */
export function verifySql(tables: Record<string, number>): string {
  const checks = Object.entries(tables).map(
    ([t, n]) => `  SELECT count(*) INTO n FROM ${t};\n  IF n <> ${n} THEN bad := bad || format(' %s: %s yerine %s;', '${t.replace(/'/g, "''")}', ${n}, n); END IF;`,
  );
  return `DO $stocktrack$\nDECLARE n bigint; bad text := '';\nBEGIN\n${checks.join('\n')}\n  IF bad <> '' THEN RAISE EXCEPTION 'Yedekteki kayıtların tamamı gelmedi.%', bad; END IF;\nEND $stocktrack$;\n`;
}
