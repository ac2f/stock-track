import type { DataSource, EntityManager } from 'typeorm';
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import { trDay } from '../../common/utils/tr-day.util';
import { AUDIT_MAINTENANCE_SETTING } from './audit-immutability';

/** Bu kadar günden eski kayıtlar arşive geçer; ekranda son bir yıl aranır. */
export const AUDIT_ARCHIVE_AFTER_DAYS = 365;

/** `audit_logs` satırı, veritabanı sütun adlarıyla (`to_jsonb`). */
export interface ArchivedRow {
  id: string;
  created_at: string;
  shop_id: string | null;
  user_id: string | null;
  user_name: string | null;
  actor_role: string;
  action: string;
  entity: string;
  entity_id: string | null;
  summary: string | null;
  changes: unknown;
  status: number | null;
  ip: string | null;
  [column: string]: unknown;
}

const TR_DAY = `(created_at AT TIME ZONE 'Europe/Istanbul')::date`;
/** Ekibe ekleme kayıtları az ve işletmenin eski çalışanını tanımakta kullanılıyor: saklama süresi boyunca yerinde kalır. */
const ARCHIVABLE = `NOT (entity = 'shops' AND action = 'members')`;

export async function packRows(rows: ArchivedRow[]): Promise<Buffer> {
  return promisify(gzip)(rows.map((r) => JSON.stringify(r)).join('\n'), { level: 9 });
}

/** Parçanın satırları. `ids` verilirse bu kimliklerin hiçbirini içermeyen parça çözümlenmez, boş döner. */
export async function unpackRows(data: Buffer, ids?: string[]): Promise<ArchivedRow[]> {
  const raw = await promisify(gunzip)(data);
  if (ids && !ids.some((id) => raw.includes(id))) return [];
  const text = raw.toString('utf8');
  return text ? text.split('\n').map((l) => JSON.parse(l) as ArchivedRow) : [];
}

const maintenance = (m: EntityManager) => m.query(`SELECT set_config('${AUDIT_MAINTENANCE_SETTING}', 'on', true)`);

/** Türkiye takviminde `days` gün önceki gün. */
const dayBefore = (now: Date, days: number) => trDay(new Date(now.getTime() - days * 86_400_000));

/**
 * Eski kayıtları gün gün arşive taşır. Her gün tek işlemdir: satırlar silinir ve sıkıştırılmış hâli yazılır,
 * ikisi birden olur ya da hiçbiri olmaz. Aynı anda iki süreç çalışırsa satırları yalnız biri alır.
 */
export async function archiveAuditLogs(ds: DataSource, olderThanDays = AUDIT_ARCHIVE_AFTER_DAYS, now = new Date()): Promise<number> {
  const limit = dayBefore(now, olderThanDays);
  let total = 0;
  for (;;) {
    const [oldest]: { day: string | null }[] = await ds.query(
      `SELECT ${TR_DAY}::text AS day FROM audit_logs
        WHERE created_at < ($1::timestamp AT TIME ZONE 'Europe/Istanbul') AND ${ARCHIVABLE} ORDER BY created_at LIMIT 1`,
      [limit],
    );
    if (!oldest?.day) return total;
    const moved = await ds.transaction(async (m) => {
      await maintenance(m);
      // to_jsonb(audit_logs): satır, silinmeden önceki son hâliyle (ör. az önce karartılmış) döner.
      const res: unknown = await m.query(
        `WITH d AS (DELETE FROM audit_logs
                     WHERE created_at >= ($1::timestamp AT TIME ZONE 'Europe/Istanbul')
                       AND created_at < (($1::timestamp + interval '1 day') AT TIME ZONE 'Europe/Istanbul') AND ${ARCHIVABLE}
                 RETURNING to_jsonb(audit_logs) AS row, created_at, id)
         SELECT row FROM d ORDER BY created_at, id`,
        [oldest.day],
      );
      const byShop = new Map<string | null, ArchivedRow[]>();
      const rows = (res as { row: ArchivedRow }[]).map((r) => r.row);
      for (const r of rows) {
        const list = byShop.get(r.shop_id);
        if (list) list.push(r);
        else byShop.set(r.shop_id, [r]);
      }
      for (const [shopId, list] of byShop) {
        const ids = (of: ArchivedRow[]) => [...new Set(of.map((r) => r.user_id).filter(Boolean))];
        await m.query(
          `INSERT INTO audit_archives (shop_id, day, row_count, user_ids, worker_ids, data) VALUES ($1, $2, $3, $4::uuid[], $5::uuid[], $6)`,
          [shopId, oldest.day, list.length, ids(list), ids(list.filter((r) => r.status != null && r.status < 300)), await packRows(list)],
        );
      }
      return rows.length;
    });
    total += moved;
    if (!moved) return total; // günü başka bir süreç taşıyor
  }
}

/** Saklama süresi dolan arşiv günlerini siler. */
export async function purgeAuditArchives(ds: DataSource, olderThanDays: number, now = new Date()): Promise<number> {
  return ds.transaction(async (m) => {
    await maintenance(m);
    const res: unknown = await m.query(
      `WITH d AS (DELETE FROM audit_archives WHERE day < $1::date RETURNING row_count)
       SELECT COALESCE(SUM(row_count), 0)::int AS n FROM d`,
      [dayBefore(now, olderThanDays)],
    );
    return (res as { n: number }[])[0]?.n ?? 0;
  });
}

/**
 * Arşivdeki satırları değiştirir (KVKK karartması). `change` değişen satırı, değişmeyecekse null döner. Çağıranın
 * `ids`: aranan kayıtların kimlikleri. Çağıranın işlemi içinde ve bakım bayrağı açıkken çalışır; canlı tablo ÖNCE karartılır ki arada taşınan gün kaçmasın.
 */
export async function rewriteArchives(
  m: EntityManager,
  shopId: string | null,
  ids: string[],
  change: (row: ArchivedRow) => ArchivedRow | null,
): Promise<number> {
  const chunks: { id: string }[] = await m.query(
    `SELECT id FROM audit_archives WHERE shop_id IS NOT DISTINCT FROM $1::uuid ORDER BY day, id`,
    [shopId],
  );
  let changed = 0;
  for (const { id } of chunks) {
    const [chunk]: { data: Buffer }[] = await m.query(`SELECT data FROM audit_archives WHERE id = $1 FOR UPDATE`, [id]);
    if (!chunk) continue;
    let touched = 0;
    const rows = (await unpackRows(chunk.data, ids)).map((r) => {
      const next = change(r);
      if (next) touched += 1;
      return next ?? r;
    });
    if (!touched) continue;
    await m.query(`UPDATE audit_archives SET data = $2 WHERE id = $1`, [id, await packRows(rows)]);
    changed += touched;
  }
  return changed;
}
