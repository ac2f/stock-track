import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityMetadata } from 'typeorm';
import { ShopScopedEntity } from '../../common/shop/shop-scoped.entity';
import { isSensitiveKey } from '../audit/audit.sanitize';
import { FILE_COLUMNS, openFile } from '../../common/files/file-store';

/** Bir seferde okunan satır sayısı (bellek sınırı: büyük işletme de akışla verilir). */
export const EXPORT_BATCH = 1000;
/** Dosya tutan tabloda (fotoğraf, prova; her biri 5 MB'a kadar) bir seferde okunan satır sayısı. */
export const EXPORT_FILE_BATCH = 4;

export interface ExportTable {
  name: string;
  columns: string[];
  /** Satırların işletmeye ait olma koşulu (verilmezse `shop_id = $1`). */
  where?: string;
  /** Sütun yerine yazılan SQL ifadesi (ör. başka tablodaki ad). */
  expr?: Record<string, string>;
  /** Dosya içeriği (bytea) tutan sütunlar. */
  files?: string[];
}

/**
 * Dükkân süzgecine bağlı olmayan (ShopScopedEntity'den türemeyen) ama işletmenin kaydı olan tablolar. Karşı işletmenin
 * iç kimlikleri, yorum yazanın hesabı ve sistem sahibinin denetim notları yazılmaz; sütunlar bu yüzden tek tek sayılır.
 */
const SHOP_NAME = (col: string) => `(SELECT s.name FROM shops s WHERE s.id = "${col}")`;
export const EXTRA_TABLES: ExportTable[] = [
  { name: 'change_requests', columns: ['id', 'created_at', 'type', 'status', 'title', 'proposed', 'snapshot', 'reason', 'requested_by_name', 'decided_at', 'decision_note'] },
  { name: 'customer_quote_actions', columns: ['id', 'created_at', 'quote_id', 'action', 'note'] },
  { name: 'quote_request_attachments', columns: ['id', 'created_at', 'deleted_at', 'request_id', 'file_name', 'mime_type', 'size_bytes', 'data'], files: ['data'] },
  { name: 'shop_labels', columns: ['id', 'created_at', 'deleted_at', 'label_name'], expr: { label_name: '(SELECT l.name FROM business_labels l WHERE l.id = label_id)' } },
  { name: 'shop_profile_photos', columns: ['id', 'created_at', 'deleted_at', 'file_name', 'mime_type', 'size', 'sort_order', 'data'], files: ['data'] },
  { name: 'shop_profiles', columns: ['id', 'created_at', 'updated_at', 'slug', 'is_public', 'intro', 'hours', 'whatsapp', 'contact_show', 'reviews_enabled', 'quote_requests_enabled'] },
  { name: 'shop_reviews', columns: ['id', 'created_at', 'author_name', 'rating', 'body', 'status', 'reply_text', 'reply_at'], where: `shop_id = $1 AND deleted_at IS NULL` },
  { name: 'shop_showcase_items', columns: ['id', 'created_at', 'deleted_at', 'kind', 'title', 'body', 'is_active', 'ends_at', 'image_mime', 'image'], files: ['image'] },
  {
    name: 'shop_transfer_items',
    columns: ['id', 'transfer_id', 'line_no', 'plate_name', 'category_name', 'measurement_type', 'quantity', 'width_mm', 'height_mm', 'unit_price', 'line_total'],
    where: `transfer_id IN (SELECT t.id FROM shop_transfers t WHERE t.from_shop_id = $1 OR t.to_shop_id = $1)`,
  },
  {
    name: 'shop_transfers',
    columns: ['id', 'created_at', 'transfer_no', 'from_shop_id', 'from_shop_name', 'to_shop_id', 'to_shop_name', 'transfer_date', 'status', 'currency', 'total_amount', 'note', 'decided_at', 'decision_note', 'cancel_note', 'cancelled_at'],
    where: `(from_shop_id = $1 OR to_shop_id = $1)`,
    expr: { from_shop_name: SHOP_NAME('from_shop_id'), to_shop_name: SHOP_NAME('to_shop_id') },
  },
];

/** İşletme kaydında yalnız sistem sahibinin gördüğü alanlar (işletme hakkındaki gizli not). */
const OWNER_ONLY = new Set(['admin_note', 'owner_id']);

/**
 * İşletmenin (tenant) tüm verisini akışla dışa aktarır. Tablolar kod listesi değil
 * varlık üst sınıfından (ShopScopedEntity) bulunur: yeni dükkân tablosu kendiliğinden
 * dahil olur; bu sınıftan türemeyenler `EXTRA_TABLES`'ta. Her sorguya işletme koşulu konur; ham SQL olduğundan dükkân süzgeci elle yazılır.
 * Parola/jeton/anahtar gibi gizli sütunlar dışarıda kalır.
 */
@Injectable()
export class ShopExportService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  tables(): ExportTable[] {
    return this.ds.entityMetadatas
      .filter((m) => m.tableType === 'regular' && isShopTable(m))
      .map((m): ExportTable => {
        const files = m.columns.filter((c) => c.type === 'bytea').map((c) => c.databaseName);
        return { name: m.tableName, columns: safeColumns(m), ...(files.length && { files }) };
      })
      .concat(EXTRA_TABLES)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Tablo başına satır sayısı (arayüzde bilgi için). */
  async counts(shopId: string): Promise<Record<string, number>> {
    const out: Record<string, number> = {};
    for (const t of this.tables()) {
      const r: { n: string }[] = await this.ds.query(`SELECT count(*) AS n FROM "${t.name}" WHERE ${t.where ?? 'shop_id = $1'}`, [shopId]);
      out[t.name] = Number(r[0]?.n ?? 0);
    }
    return out;
  }

  /** Bir tablonun satırlarını sayfa sayfa verir (anahtar sıralı; bellekte tutulmaz). */
  async *rows(shopId: string, table: ExportTable): AsyncGenerator<Record<string, unknown>[]> {
    const cols = table.columns.map((c) => (table.expr?.[c] ? `${table.expr[c]} AS "${c}"` : `"${c}"`)).join(', ');
    const limit = table.files ? EXPORT_FILE_BATCH : EXPORT_BATCH;
    let after: string | null = null;
    for (;;) {
      const batch: Record<string, unknown>[] = await this.ds.query(
        `SELECT ${cols} FROM "${table.name}" WHERE ${table.where ?? 'shop_id = $1'} AND ($2::uuid IS NULL OR id > $2::uuid) ORDER BY id LIMIT ${limit}`,
        [shopId, after],
      );
      if (!batch.length) return;
      // Klasörde duran görselin göstergesi değil kendisi verilir.
      for (const { column } of FILE_COLUMNS.filter((c) => c.table === table.name)) {
        for (const row of batch) if (Buffer.isBuffer(row[column])) row[column] = await openFile(row[column]).catch(() => null);
      }
      yield batch;
      if (batch.length < limit) return;
      after = String(batch[batch.length - 1].id);
    }
  }

  /** İşletme kaydı ve üyelikleri (başka dükkân ya da kullanıcı gizlisi yok). */
  async shopHeader(shopId: string) {
    const shopMeta = this.ds.getMetadata('shops');
    const cols = safeColumns(shopMeta).filter((c) => !OWNER_ONLY.has(c)).map((c) => `"${c}"`).join(', ');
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
        await write(batch.map((r) => (first ? ((first = false), '') : ',') + JSON.stringify(filesAsBase64(r))).join(''));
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

/** Dosya içeriği JSON'da base64 metindir (öntanımlı çeviri her baytı ayrı sayı yazar: dosya dört katına çıkar). */
function filesAsBase64(row: Record<string, unknown>): Record<string, unknown> {
  const out = { ...row };
  for (const [k, v] of Object.entries(out)) if (Buffer.isBuffer(v)) out[k] = v.toString('base64');
  return out;
}

/** CSV hücresi: ; ayracı, tırnak kaçışı ve formül enjeksiyonuna karşı önek. */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  // Excel hücresi en çok 32.767 karakter alır; dosyanın kendisi JSON'dadır.
  if (Buffer.isBuffer(v)) return `[dosya, ${v.length} bayt; içeriği JSON dışa aktarımında]`;
  let s = v instanceof Date ? v.toISOString() : typeof v === 'object' ? JSON.stringify(v) : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = `'${s}`;
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
