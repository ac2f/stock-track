import { NotFoundException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';

/**
 * Görsel ve eklerin veritabanı dışındaki yeri (docs/DATABASE.md § Dosya klasörü). Dosya içeriğinin özetiyle (SHA-256)
 * adlanır: aynı dosya bir kez durur, bir kez yazılan dosya değişmez. Veritabanındaki `bytea` sütununda dosyanın yerine
 * {@link pointerTo} ile üretilen kısa gösterge durur.
 *
 * Klasör kullanılamıyorsa (kapalı, kalıcı değil, disk dolu) dosya eskisi gibi veritabanına yazılır; okuma iki hâli de tanır.
 */
const MAGIC = Buffer.from('stocktrack-dosya:1:', 'latin1');
const POINTER_LENGTH = MAGIC.length + 32;
/** Göstergenin `pg_dump` çıktısındaki yazılışı. */
export const POINTER_HEX = new RegExp(`${MAGIC.toString('hex')}([0-9a-f]{64})`, 'g');
export const POINTER_HEX_LENGTH = POINTER_LENGTH * 2;
/** Dosyası klasörde duran satırın SQL koşulu. */
export const pointerSql = (column: string) => `(octet_length(${column}) = ${POINTER_LENGTH} AND substring(${column} from 1 for ${MAGIC.length}) = '\\x${MAGIC.toString('hex')}'::bytea)`;

/** Klasöre taşınan sütunlar. (İşletme logosu yerel sunuculara da gittiği için veritabanında kalır.) */
export const FILE_COLUMNS: readonly { table: string; column: string }[] = [
  { table: 'field_attachments', column: 'data' },
  { table: 'field_proofs', column: 'data' },
  { table: 'quote_request_attachments', column: 'data' },
  { table: 'shop_profile_photos', column: 'data' },
  { table: 'shop_showcase_items', column: 'image' },
];

export const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');
export const pointerTo = (sha: string) => Buffer.concat([MAGIC, Buffer.from(sha, 'hex')]);
export function pointedSha(value: Buffer): string | null {
  return value.length === POINTER_LENGTH && value.subarray(0, MAGIC.length).equals(MAGIC) ? value.subarray(MAGIC.length).toString('hex') : null;
}

/** `ab/<özet>`: tek klasörde on binlerce dosya birikmesin. */
export const filePath = (dir: string, sha: string) => path.join(dir, sha.slice(0, 2), sha);

/** Dosyayı yarım kalmayacak biçimde yazar (önce başka adla, diske indikten sonra yerine). */
export async function putFile(dir: string, sha: string, data: Buffer): Promise<void> {
  const target = filePath(dir, sha);
  const now = new Date();
  // Zaten varsa tarihi yenilenir: temizlik onu yeni yüklenmiş saysın.
  if (await fs.utimes(target, now, now).then(() => fs.stat(target)).then((s) => s.size === data.length, () => false)) return;
  await fs.mkdir(path.dirname(target), { recursive: true });
  const partial = `${target}.${randomUUID()}.partial`;
  try {
    const h = await fs.open(partial, 'w');
    try {
      await h.writeFile(data);
      await h.sync();
    } finally {
      await h.close();
    }
    await fs.rename(partial, target);
  } catch (err) {
    await fs.unlink(partial).catch(() => undefined);
    throw err;
  }
}

/** Dosya yoksa ya da bozulmuşsa null. */
export async function readFile(dir: string, sha: string): Promise<Buffer | null> {
  const data = await fs.readFile(filePath(dir, sha)).catch(() => null);
  return data && sha256(data) === sha ? data : null;
}

interface StoreConfig {
  /** Asıl klasör. */
  dir: string;
  /** Yedek klasöründeki kopyalar. */
  copyDir: string;
  /** Yeni dosyalar klasöre yazılsın mı; değilse veritabanına yazılır (okuma yine çalışır). */
  writable: boolean;
  warn: (message: string) => void;
}
let config: StoreConfig | null = null;

export function configureFileStore(next: StoreConfig | null): void {
  config = next;
}
export const fileStore = () => config;

/** Sütuna yazılacak değer: dosya klasöre yazılır ve göstergesi döner; yazılamazsa dosyanın kendisi döner. */
export async function keepFile(data: Buffer): Promise<Buffer> {
  // Göstergeye benzeyen bir yükleme başka bir dosyayı okutmasın.
  if (pointedSha(data)) throw new Error('Geçersiz dosya içeriği.');
  if (!config?.writable) return data;
  const sha = sha256(data);
  try {
    await putFile(config.dir, sha, data);
    return pointerTo(sha);
  } catch (err) {
    config.warn(`Dosya klasöre yazılamadı, veritabanına yazılıyor: ${(err as Error).message}`);
    return data;
  }
}

/** Göstergenin dosyası; klasörde yoksa ya da bozuksa yedekteki kopyadan geri konur. Yoksa null. */
export async function findFile(sha: string): Promise<Buffer | null> {
  if (!config) return null;
  const data = await readFile(config.dir, sha);
  if (data) return data;
  const copy = await readFile(config.copyDir, sha);
  if (!copy) return null;
  config.warn(`Klasörde bulunmayan dosya yedekten geri kondu: ${sha.slice(0, 12)}…`);
  await fs.unlink(filePath(config.dir, sha)).catch(() => undefined);
  await putFile(config.dir, sha, copy).catch(() => undefined);
  return copy;
}

/** Sütundaki değerin asıl içeriği (gösterge ya da dosyanın kendisi). */
export async function openFile(value: Buffer): Promise<Buffer> {
  const sha = pointedSha(value);
  if (!sha) return value;
  const data = await findFile(sha);
  if (data) return data;
  config?.warn(`Dosya bulunamadı: ${sha}`);
  throw new NotFoundException('Dosya sunucuda bulunamadı.');
}
