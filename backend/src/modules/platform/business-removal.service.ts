import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import type { SyncConfig } from '../../config/configuration';
import { BackupsService } from '../backups/backups.service';
import { LicenseService } from '../licensing/license.service';

/** Silinen işletme bu kadar gün geri alınabilir; sonra yedek alınıp verisi kalıcı silinir. */
export const RESTORE_DAYS = 30;

/** Kalıcı silmede kalan tablolar: denetim kaydı değiştirilemez, eşitleme günlüğü kendi süresinde, kurulum lisansları sistem sahibinindir. */
export const KEEP_ON_PURGE = new Set(['audit_logs', 'audit_archives', 'sync_changes', 'replica_outbox', 'issued_licenses']);

/** Onay kutusuna yazılan ad işletmenin adı mı? (büyük/küçük harf ve fazla boşluk önemsiz) */
export function sameName(a: string, b: string): boolean {
  const n = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr');
  return !!n(a) && n(a) === n(b);
}

/**
 * İşletme silme: hemen kapanır (kimse giremez, bağlantıları ve vitrini çalışmaz), 30 gün geri alınabilir. Süre dolunca önce
 * yedek alınır, sonra verisi kalıcı silinir. İşletme satırı yalnız adıyla kalır: başka işletmelerin belgelerinde adı okunur.
 */
@Injectable()
export class BusinessRemovalService {
  private readonly logger = new Logger(BusinessRemovalService.name);
  private readonly enabled: boolean;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly backups: BackupsService,
    private readonly license: LicenseService,
    config: ConfigService,
  ) {
    this.enabled = (config.get<boolean>('scheduler.enabled') ?? true) && config.get<SyncConfig>('sync')?.role !== 'replica';
  }

  /** Ana işletmeyi şubeleriyle, şubeyi tek başına kapatır. */
  async remove(id: string, typedName: string): Promise<void> {
    await this.dataSource.transaction(async (m) => {
      const [shop]: { name: string }[] = await m.query(`SELECT name FROM shops WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`, [id]);
      if (!shop) throw new NotFoundException('İşletme bulunamadı.');
      if (!sameName(typedName, shop.name)) throw new BadRequestException('Yazdığınız ad işletmenin adıyla aynı değil.');
      const [{ n }]: { n: string }[] = await m.query(
        `SELECT COUNT(*) AS n FROM shops WHERE deleted_at IS NULL AND is_active AND id <> $1 AND parent_shop_id IS DISTINCT FROM $1`,
        [id],
      );
      if (!Number(n)) throw new BadRequestException('Son açık işletme silinemez.');
      await m.query(
        `UPDATE shops SET removed_was_active = is_active, is_active = false, deleted_at = now(), updated_at = now()
          WHERE (id = $1 OR parent_shop_id = $1) AND deleted_at IS NULL`,
        [id],
      );
    });
  }

  /** Aynı anda silinen şubeler de geri gelir; önceden tek başına silinmiş şube silinmiş kalır. */
  async restore(id: string): Promise<void> {
    await this.dataSource.transaction(async (m) => {
      const [shop]: { parent_shop_id: string | null; parent_gone: boolean }[] = await m.query(
        `SELECT s.parent_shop_id, p.deleted_at IS NOT NULL AS parent_gone
           FROM shops s LEFT JOIN shops p ON p.id = s.parent_shop_id
          WHERE s.id = $1 AND s.deleted_at IS NOT NULL AND s.purged_at IS NULL FOR UPDATE OF s`,
        [id],
      );
      if (!shop) throw new NotFoundException('Geri alınacak işletme bulunamadı.');
      if (shop.parent_shop_id && shop.parent_gone) throw new BadRequestException('Önce ana işletmeyi geri alın.');
      if (!shop.parent_shop_id) await this.license.assertCanAddBusiness(m);
      await m.query(
        `UPDATE shops SET is_active = COALESCE(removed_was_active, true), removed_was_active = NULL, deleted_at = NULL, updated_at = now()
          WHERE purged_at IS NULL AND (id = $1 OR (parent_shop_id = $1 AND deleted_at = (SELECT deleted_at FROM shops WHERE id = $1)))`,
        [id],
      );
    });
  }

  @Cron(process.env.BUSINESS_PURGE_CRON || '40 4 * * *')
  async handle(): Promise<void> {
    if (!this.enabled) return;
    try {
      await this.purgeDue();
    } catch (err) {
      this.logger.error(`Silinen işletmeler temizlenemedi (yarın yeniden denenir): ${(err as Error).message}`);
    }
  }

  /** Süresi dolmuş silinenleri kalıcı temizler; yedek alınamazsa hiçbirine dokunmaz. */
  async purgeDue(): Promise<number> {
    const due: { id: string; name: string }[] = await this.dataSource.query(
      `SELECT id, name FROM shops WHERE deleted_at < now() - make_interval(days => $1) AND purged_at IS NULL ORDER BY parent_shop_id NULLS LAST`,
      [RESTORE_DAYS],
    );
    if (!due.length) return 0;
    const backup = await this.backups.createBackup(true);
    let done = 0;
    for (const s of due) {
      const ok = await this.dataSource.transaction((m) => this.purge(m, s.id));
      if (!ok) continue;
      done++;
      this.logger.warn(`Silinen işletmenin verisi kalıcı silindi: ${s.name} (${s.id}). Önceki yedek: ${backup.fileName}`);
    }
    return done;
  }

  private async purge(m: EntityManager, shopId: string): Promise<boolean> {
    // Aynı anda geri alınmış olabilir: satır kilitlenip yeniden bakılır.
    const rows: unknown[] = await m.query(
      `SELECT 1 FROM shops WHERE id = $1 AND purged_at IS NULL AND deleted_at < now() - make_interval(days => $2) FOR UPDATE`,
      [shopId, RESTORE_DAYS],
    );
    if (!rows.length) return false;
    const members: { user_id: string }[] = await m.query(`SELECT user_id FROM shop_members WHERE shop_id = $1`, [shopId]);
    let left: string[] = (
      (await m.query(
        `SELECT c.table_name FROM information_schema.columns c JOIN information_schema.tables t USING (table_schema, table_name)
          WHERE c.table_schema = current_schema() AND c.column_name = 'shop_id' AND t.table_type = 'BASE TABLE' ORDER BY 1`,
      )) as { table_name: string }[]
    )
      .map((r) => r.table_name)
      .filter((t) => !KEEP_ON_PURGE.has(t));
    // Birbirine bağlı tablolar: başkasının bağlı olduğu tablo sonraki geçişte silinir.
    while (left.length) {
      const blocked: string[] = [];
      let last: Error | null = null;
      for (const table of left) {
        await m.query('SAVEPOINT purge_table');
        try {
          await m.query(`DELETE FROM "${table}" WHERE shop_id = $1`, [shopId]);
          await m.query('RELEASE SAVEPOINT purge_table');
        } catch (err) {
          if ((err as { code?: string }).code !== '23503') throw err;
          await m.query('ROLLBACK TO SAVEPOINT purge_table');
          last = err as Error;
          blocked.push(table);
        }
      }
      if (blocked.length === left.length) throw last ?? new Error('Silinemeyen tablo kaldı.');
      left = blocked;
    }
    await m.query(`DELETE FROM shop_partner_grants WHERE grantor_shop_id = $1 OR grantee_shop_id = $1`, [shopId]);
    await m.query(`UPDATE customers SET linked_shop_id = NULL WHERE linked_shop_id = $1`, [shopId]);
    await m.query(`UPDATE suppliers SET linked_shop_id = NULL WHERE linked_shop_id = $1`, [shopId]);
    const [{ owner_id }]: { owner_id: string | null }[] = await m.query(`SELECT owner_id FROM shops WHERE id = $1`, [shopId]);
    await m.query(
      `UPDATE shops SET purged_at = now(), owner_id = NULL, legal_name = NULL, contact_person = NULL, phone = NULL, email = NULL, website = NULL,
              address_line = NULL, description = NULL, admin_note = NULL, updated_at = now() WHERE id = $1`,
      [shopId],
    );
    // Başka işletmesi kalmayan personelin hesabı kapanır (kayıtlardaki "yapan kişi" adı başka işletmede geçiyorsa okunur kalır).
    const ids = members.map((r) => r.user_id);
    const gone = `u.id = ANY($1::uuid[]) AND u.role <> 'owner' AND NOT EXISTS (SELECT 1 FROM shop_members x WHERE x.user_id = u.id)`;
    await m.query(`UPDATE user_sessions SET revoked_at = now(), revoked_reason = 'owner' WHERE revoked_at IS NULL AND user_id IN (SELECT u.id FROM users u WHERE ${gone})`, [ids]);
    await m.query(
      `UPDATE users u SET deleted_at = COALESCE(u.deleted_at, now()), is_active = false, phone = NULL, telegram_user_id = NULL,
              email = 'silinmis-' || u.id || '@hesap.invalid', updated_at = now() WHERE ${gone}`,
      [ids],
    );
    await m.query(`DELETE FROM format_changes f WHERE f.record_id = $2 OR f.record_id IN (SELECT u.id FROM users u WHERE ${gone})`, [ids, owner_id]);
    if (owner_id) await m.query(`DELETE FROM business_owners o WHERE o.id = $1 AND NOT EXISTS (SELECT 1 FROM shops s WHERE s.owner_id = o.id)`, [owner_id]);
    return true;
  }
}
