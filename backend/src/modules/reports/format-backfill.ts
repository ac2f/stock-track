import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { formatText, TextKind } from '../../common/utils/text-format.util';

const logger = new Logger('FormatBackfill');

/** Tablo → biçimlenecek sütunlar. `users.email` yoktur: hep küçük harfle yazılır ve girişin anahtarıdır. */
export const FORMAT_COLUMNS: Record<string, Record<string, TextKind>> = {
  customers: { name: 'name', company_name: 'name', phone: 'phone', email: 'email', tax_number: 'tax', address: 'lines' },
  suppliers: { name: 'name', contact_name: 'name', phone: 'phone', email: 'email', tax_number: 'tax', address: 'lines' },
  users: { full_name: 'name', phone: 'phone' },
  shops: { legal_name: 'name', contact_person: 'name', phone: 'phone', email: 'email', website: 'website', address_line: 'lines' },
  business_owners: { name: 'name', contact_person: 'name', phone: 'phone', email: 'email' },
  customer_accounts: { full_name: 'name', company_name: 'name', phone: 'phone' },
  quote_requests: { contact_phone: 'phone', contact_email: 'email' },
  app_settings: { business_phone: 'phone', business_tax_no: 'tax', business_address: 'lines' },
  system_settings: { support_phone: 'phone', support_email: 'email' },
  shop_profiles: { whatsapp: 'phone' },
  bank_accounts: { iban: 'iban' },
  vehicles: { plate_number: 'plate' },
};

/**
 * Eski kayıtları girişteki biçime çevirir; önceki değer `format_changes` tablosunda kalır. Anlaşılamayan değere dokunulmaz
 * (Raporlar › Veri kontrolü listeler). Her açılışta çalışır, biçimli kayıtta yapacak işi yoktur. Değişiklik günlüğüne
 * yazmaz: her sunucu aynı sonucu kendi veritabanında üretir.
 */
export async function backfillFormats(dataSource: DataSource): Promise<number> {
  const known: { t: string; c: string }[] = await dataSource.query(
    `SELECT table_name AS t, column_name AS c FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = ANY($1)`,
    [Object.keys(FORMAT_COLUMNS)],
  );
  const has = new Set(known.map((k) => `${k.t}.${k.c}`));
  let done = 0;
  let skipped = 0;
  for (const [table, all] of Object.entries(FORMAT_COLUMNS)) {
    const columns = Object.entries(all).filter(([c]) => has.has(`${table}.${c}`));
    if (!columns.length || !has.has(`${table}.id`)) continue;
    const shop = table === 'shops' ? 'id' : has.has(`${table}.shop_id`) ? 'shop_id' : 'NULL::uuid';
    let last = '00000000-0000-0000-0000-000000000000';
    for (;;) {
      const rows: Record<string, string | null>[] = await dataSource.query(
        `SELECT id, ${shop} AS _shop, ${columns.map(([c]) => c).join(', ')} FROM ${table} WHERE id > $1 ORDER BY id LIMIT 1000`,
        [last],
      );
      if (!rows.length) break;
      last = rows[rows.length - 1].id!;
      const edits = rows.flatMap((r) =>
        columns.flatMap(([c, kind]) => {
          const old = r[c];
          const next = old ? formatText(kind, old) : old;
          return old && next && next !== old ? [{ id: r.id!, shop: r._shop, c, old, next }] : [];
        }),
      );
      if (!edits.length) continue;
      await dataSource.transaction(async (m) => {
        await m.query(`SELECT set_config('stocktrack.sync_origin', 'upstream', true)`);
        for (const e of edits) {
          await m.query('SAVEPOINT fmt');
          try {
            // Bu arada değişmişse dokunulmaz.
            await m.query(
              `WITH u AS (UPDATE ${table} SET ${e.c} = $2 WHERE id = $1 AND ${e.c} = $3 RETURNING id)
               INSERT INTO format_changes (shop_id, table_name, record_id, column_name, old_value, new_value)
               SELECT $4::uuid, $5, id, $6, $3::text, $2::text FROM u`,
              [e.id, e.next, e.old, e.shop, table, e.c],
            );
            await m.query('RELEASE SAVEPOINT fmt');
            done++;
          } catch (err) {
            // Biçimlenince başka kayıtla aynı olan tekil değer (aynı plaka iki kez): eski haliyle kalır.
            if ((err as { code?: string }).code !== '23505') throw err;
            await m.query('ROLLBACK TO SAVEPOINT fmt');
            skipped++;
          }
        }
      });
    }
  }
  if (done || skipped) logger.log(`${done} alan biçimlendi${skipped ? `, ${skipped} alan başka kayıtla aynı olacağı için bırakıldı` : ''}.`);
  return done;
}
