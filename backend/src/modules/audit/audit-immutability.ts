import type { DataSource } from 'typeorm';

/** Bakım bayrağı: yalnız saklama süresi temizliği ve KVKK karartması işlem içinde açar. */
export const AUDIT_MAINTENANCE_SETTING = 'stocktrack.audit_maintenance';

/**
 * audit_logs tablosunu YALNIZ EKLENİR yapar (idempotent): UPDATE/DELETE/TRUNCATE
 * veritabanı düzeyinde reddedilir; uygulama hatası ya da elle SQL kaydı bozamaz.
 * Bilinçli bakım işlemi, kendi transaction'ında `set_config(<bayrak>, 'on', true)` yapar.
 */
export async function installAuditImmutability(ds: DataSource): Promise<void> {
  await ds.query(`
    CREATE OR REPLACE FUNCTION audit_logs_guard() RETURNS trigger AS $$
    BEGIN
      IF current_setting('${AUDIT_MAINTENANCE_SETTING}', true) = 'on' THEN
        IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
        IF TG_OP = 'TRUNCATE' THEN RETURN NULL; END IF;
        RETURN NEW;
      END IF;
      RAISE EXCEPTION 'audit_logs yalnız eklenir; değiştirilemez ya da silinemez' USING ERRCODE = '42501';
    END $$ LANGUAGE plpgsql`);
  await ds.query(`DROP TRIGGER IF EXISTS audit_logs_no_change ON audit_logs`);
  await ds.query(
    `CREATE TRIGGER audit_logs_no_change BEFORE UPDATE OR DELETE ON audit_logs
       FOR EACH ROW EXECUTE FUNCTION audit_logs_guard()`,
  );
  await ds.query(`DROP TRIGGER IF EXISTS audit_logs_no_truncate ON audit_logs`);
  await ds.query(
    `CREATE TRIGGER audit_logs_no_truncate BEFORE TRUNCATE ON audit_logs
       FOR EACH STATEMENT EXECUTE FUNCTION audit_logs_guard()`,
  );
}

/** Aynı koruma arşiv tablosunda: arşiv de yalnız eklenir. */
export async function installArchiveImmutability(ds: DataSource): Promise<void> {
  await ds.query(`DROP TRIGGER IF EXISTS audit_archives_no_change ON audit_archives`);
  await ds.query(
    `CREATE TRIGGER audit_archives_no_change BEFORE UPDATE OR DELETE ON audit_archives
       FOR EACH ROW EXECUTE FUNCTION audit_logs_guard()`,
  );
  await ds.query(`DROP TRIGGER IF EXISTS audit_archives_no_truncate ON audit_archives`);
  await ds.query(
    `CREATE TRIGGER audit_archives_no_truncate BEFORE TRUNCATE ON audit_archives
       FOR EACH STATEMENT EXECUTE FUNCTION audit_logs_guard()`,
  );
}

/** Saklama süresi dolan kayıtları siler (bakım bayrağıyla). Silinen sayıyı döner. */
export async function purgeAuditLogs(ds: DataSource, olderThanDays: number): Promise<number> {
  return ds.transaction(async (m) => {
    await m.query(`SELECT set_config('${AUDIT_MAINTENANCE_SETTING}', 'on', true)`);
    const res: unknown = await m.query(
      `WITH d AS (DELETE FROM audit_logs WHERE created_at < now() - ($1::int * interval '1 day') RETURNING 1)
       SELECT count(*)::int AS n FROM d`,
      [olderThanDays],
    );
    return (res as { n: number }[])[0]?.n ?? 0;
  });
}
