import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityMetadata } from 'typeorm';
import { ShopScopedEntity } from '../../common/shop/shop-scoped.entity';
import { isSensitiveKey } from '../audit/audit.sanitize';
import { FILE_COLUMNS, openFile } from '../../common/files/file-store';

/** Bir seferde okunan satır sayısı (bellek sınırı: büyük işletme de akışla verilir). */
export const EXPORT_BATCH = 1000;

export interface ExportTable {
  name: string;
  columns: string[];
}

/**
 * İşletmenin (tenant) tüm verisini akışla dışa aktarır. Tablolar kod listesi değil
 * varlık üst sınıfından (ShopScopedEntity) bulunur: yeni dükkân tablosu kendiliğinden
 * dahil olur. Her sorguya `shop_id = $1` konur; ham SQL olduğundan dükkân süzgeci elle yazılır.
 * Parola/jeton/anahtar gibi gizli sütunlar dışarıda kalır.
 */
@Injectable()
export class ShopExportService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  tables(): ExportTable[] {
    return this.ds.entityMetadatas
      .filter((m) => m.tableType === 'regular' && isShopTable(m))
      .map((m) => ({ name: m.tableName, columns: safeColumns(m) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Tablo başına satır sayısı (arayüzde bilgi için). */
  async counts(shopId: string): Promise<Record<string, number>> {
    const out: Record<string, number> = {};
    for (const t of this.tables()) {
      const r: { n: string }[] = await this.ds.query(`SELECT count(*) AS n FROM "${t.name}" WHERE shop_id = $1`, [shopId]);
      out[t.name] = Number(r[0]?.n ?? 0);
    }
    return out;
  }

  /** Bir tablonun satırlarını sayfa sayfa verir (anahtar sıralı; bellekte tutulmaz). */
  async *rows(shopId: string, table: ExportTable): AsyncGenerator<Record<string, unknown>[]> {
    const cols = table.columns.map((c) => `"${c}"`).join(', ');
    let after: string | null = null;
    for (;;) {
      const batch: Record<string, unknown>[] = await this.ds.query(
        `SELECT ${cols} FROM "${table.name}" WHERE shop_id = $1 AND ($2::uuid IS NULL OR id > $2::uuid) ORDER BY id LIMIT ${EXPORT_BATCH}`,
        [shopId, after],
      );
      if (!batch.length) return;
      // Klasörde duran görselin göstergesi değil kendisi verilir.
      for (const { column } of FILE_COLUMNS.filter((c) => c.table === table.name)) {
        for (const row of batch) if (Buffer.isBuffer(row[column])) row[column] = await openFile(row[column]).catch(() => null);
      }
      yield batch;
      if (batch.length < EXPORT_BATCH) return;
      after = String(batch[batch.length - 1].id);
    }
  }

  /** İşletme kaydı ve üyelikleri (başka dükkân ya da kullanıcı gizlisi yok). */
  async shopHeader(shopId: string) {
    const shopMeta = this.ds.getMetadata('shops');
    const cols = safeColumns(shopMeta).map((c) => `"${c}"`).join(', ');
    const shop: unknown[] = await this.ds.query(`SELECT ${cols} FROM shops WHERE id = $1`, [shopId]);
    const members: unknown[] = await this.ds.query(
      `SELECT u.id AS user_id, u.full_name, u.email, u.phone, m.is_admin, m.permissions, m.created_at
         FROM shop_members m JOIN users u ON u.id = m.user_id WHERE m.shop_id = $1 ORDER BY u.full_name`,
      [shopId],
    );
    return { shop: shop[0] ?? null, members };
  }

  /** JSON akışı: `write` her parçayı yazar (geri basınç çağırana ait). */
  async streamJson(shopId: string, write: (chunk: string) => Promise<void>): Promise<void> {
    const header = await this.shopHeader(shopId);
    await write(
      `{"exportedAt":${JSON.stringify(new Date().toISOString())},"kind":"shop-export","shop":${JSON.stringify(header.shop)},` +
        `"members":${JSON.stringify(header.members)},"tables":{`,
    );
    let firstTable = true;
    for (const t of this.tables()) {
      await write(`${firstTable ? '' : ','}${JSON.stringify(t.name)}:[`);
      firstTable = false;
      let first = true;
      for await (const batch of this.rows(shopId, t)) {
        await write(batch.map((r) => (first ? ((first = false), '') : ',') + JSON.stringify(r)).join(''));
      }
      await write(']');
    }
    await write('}}');
  }

  /** Tek tablo CSV (Excel'de açılır; UTF-8 BOM'lu). */
  async streamCsv(shopId: string, tableName: string, write: (chunk: string) => Promise<void>): Promise<boolean> {
    const t = this.tables().find((x) => x.name === tableName);
    if (!t) return false;
    await write('﻿' + t.columns.map(csvCell).join(';') + '\r\n');
    for await (const batch of this.rows(shopId, t)) {
      await write(batch.map((r) => t.columns.map((c) => csvCell(r[c])).join(';') + '\r\n').join(''));
    }
    return true;
  }
}

function isShopTable(m: EntityMetadata): boolean {
  const t = m.target;
  return typeof t === 'function' && t.prototype instanceof ShopScopedEntity;
}

function safeColumns(m: EntityMetadata): string[] {
  return m.columns.map((c) => c.databaseName).filter((n) => !isSensitiveKey(n));
}

/** CSV hücresi: ; ayracı, tırnak kaçışı ve formül enjeksiyonuna karşı önek. */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  let s = v instanceof Date ? v.toISOString() : typeof v === 'object' ? JSON.stringify(v) : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = `'${s}`;
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
