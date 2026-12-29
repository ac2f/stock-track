import { Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { buildPaginatedResult, PaginatedResult } from '../../common/dto/paginated-result';
import { ShopContext } from '../../common/shop/shop-context';
import { foldedWords, sqlFold } from '../../common/utils/search.util';
import { filterFrom, filterTo, trDay } from '../../common/utils/tr-day.util';
import { MaterialPlate } from '../materials/entities/material-plate.entity';
import { QueryStockHistoryDto } from './dto/stock-history.dto';
import { MOVEMENT_LABELS, stockUnitOf } from './stock-ledger.service';

/** Silinen girişin stoktan çıkış hareketi: `ref_id` silinen giriş hareketidir. */
export const ENTRY_REMOVED = 'stock_entry';

export interface StockHistoryRow {
  /** Girişte hareketin kimliği (silme bununla yapılır). */
  id: string;
  kind: 'in' | 'cut' | 'sold' | 'other';
  day: string;
  at: Date;
  plateId: string;
  name: string;
  label: string;
  quantity: number;
  unit: string | null;
  widthMm: number | null;
  heightMm: number | null;
  lengthM: number | null;
  /** İşin ya da satışın müşterisi; girişte malın sahibi (müşteri malı). */
  customer: string | null;
  quoteNo: string | null;
  supplier: string | null;
  by: string | null;
  note: string | null;
  refType: string | null;
  refId: string | null;
  /** Girişten sonradan silinen miktar; kim ve ne zaman. */
  removed: { quantity: number; by: string | null; at: Date } | null;
  removable: boolean;
}

interface RawRow {
  kind: StockHistoryRow['kind'];
  id: string;
  at: Date;
  type: string;
  plate_id: string;
  plate_ids: string[] | null;
  movement_ids: string[] | null;
  quantity: string;
  w: string | null;
  h: string | null;
  len: string | null;
  customer: string | null;
  quote_no: string | null;
  supplier: string | null;
  user_id: string | null;
  note: string | null;
  ref_type: string | null;
  ref_id: string | null;
  total: string;
}

const TR = `'Europe/Istanbul'`;
const COLS = `kind, id, at, type, plate_id, plate_ids, movement_ids, quantity, w, h, len, customer, quote_no, supplier, user_id, note, ref_type, ref_id, words`;
/** Kalemin aranabilir alanları (adı veritabanında durmaz, alanlarından üretilir). */
const PLATE_WORDS = `concat_ws(' ', cat.name, t.name, p.brand, p.color, p.variant, p.sku, trim_scale(p.thickness_mm) || 'mm', trim_scale(p.thickness_mm) || ' mm')`;
const PLATE_JOIN = `JOIN material_plates p ON p.id = x.plate_id
  LEFT JOIN material_templates t ON t.id = p.template_id LEFT JOIN material_categories cat ON cat.id = t.category_id`;

/** Tabakadan bugüne kadar düşen en ve boy: girişteki ebat = bugünkü + düşen. */
const CONSUMED = `SELECT plate_id, SUM(w) AS w, SUM(h) AS h FROM (
    SELECT plate_id, consumed_width_mm AS w, consumed_height_mm AS h FROM processing_jobs
     WHERE shop_id = $1 AND deleted_at IS NULL AND plate_id IS NOT NULL AND (consumed_width_mm > 0 OR consumed_height_mm > 0)
    UNION ALL
    SELECT i.plate_id, i.consumed_width_mm, i.consumed_height_mm FROM sale_items i JOIN sales s ON s.id = i.sale_id AND s.deleted_at IS NULL
     WHERE i.shop_id = $1 AND i.deleted_at IS NULL AND i.plate_id IS NOT NULL AND (i.consumed_width_mm > 0 OR i.consumed_height_mm > 0)
  ) z GROUP BY plate_id`;
const firstSize = (column: string, used: string) =>
  `(CASE WHEN pl.measurement_type = 'area' THEN COALESCE(pl.${column}, 0) + COALESCE(k.${used}, 0) END)`;
const FIRST_W = firstSize('width_mm', 'w');
const FIRST_H = firstSize('height_mm', 'h');

/**
 * Girişler: birlikte girilen aynı malın tabakaları (her tabaka ayrı kayıt) tek satırdır. Alımda satırlar alım kaydına göre
 * toplanır (adet sonradan artırıldıysa da). Tarih, elle yazılan geliş günü ya da alım günüdür.
 */
const entriesSql = (where: string) => `
  SELECT 'in' AS kind, x.id, x.at, x.type, x.plate_id, x.plate_ids, x.movement_ids, x.quantity,
         x.w, x.h, NULL::numeric AS len, c.name AS customer, NULL::text AS quote_no,
         sup.name AS supplier, x.user_id, x.note, x.ref_type, x.ref_id,
         concat_ws(' ', ${PLATE_WORDS}, c.name, sup.name) AS words
    FROM (
      SELECT min(m.id::text)::uuid AS id, m.type, m.ref_type, m.ref_id, m.owner_customer_id,
             min(CASE WHEN m.type = 'purchase' THEN COALESCE(po.purchase_date, m.created_at)
                      WHEN m.type = 'initial' AND pl.added_at IS NOT NULL AND pl.added_at <> (m.created_at AT TIME ZONE ${TR})::date
                        THEN (pl.added_at + interval '12 hours') AT TIME ZONE ${TR}
                      ELSE m.created_at END) AS at,
             (array_agg(m.plate_id ORDER BY pl.sku, m.id))[1] AS plate_id, array_agg(DISTINCT m.plate_id) AS plate_ids,
             array_agg(m.id) AS movement_ids, SUM(m.quantity) AS quantity, (array_agg(m.user_id ORDER BY m.created_at))[1] AS user_id,
             min(m.note) AS note, (array_agg(po.supplier_id))[1] AS supplier_id, ${FIRST_W} AS w, ${FIRST_H} AS h
        FROM stock_movements m
        JOIN material_plates pl ON pl.id = m.plate_id
        LEFT JOIN purchase_orders po ON m.ref_type = 'purchase' AND po.id = m.ref_id
        LEFT JOIN (${CONSUMED}) k ON k.plate_id = m.plate_id
       WHERE m.shop_id = $1 AND m.deleted_at IS NULL AND m.quantity > 0 AND m.type IN ('initial', 'purchase', 'transfer_in')
         AND NOT (m.type = 'initial' AND m.ref_type IS NOT DISTINCT FROM 'processing_job') ${where}
       GROUP BY CASE WHEN m.type = 'purchase' AND m.ref_id IS NOT NULL THEN NULL ELSE m.created_at END, m.type, m.ref_type, m.ref_id,
                m.owner_customer_id, m.warehouse_id, pl.template_id, pl.brand_id, pl.brand, pl.color_id, pl.color, pl.variant,
                pl.thickness_mm, pl.size_id, pl.added_at, ${FIRST_W}, ${FIRST_H}
    ) x ${PLATE_JOIN}
    LEFT JOIN customers c ON c.id = x.owner_customer_id
    LEFT JOIN suppliers sup ON sup.id = x.supplier_id`;

/** Kesilenler: malzemesi stoktan düşen ya da biten işler. İptal edilen iş görünmez (mal geri dönmüştür). */
const CUTS_SQL = `
  SELECT 'cut' AS kind, x.id, x.at, 'processing' AS type, x.plate_id, NULL::uuid[] AS plate_ids, NULL::uuid[] AS movement_ids, x.quantity,
         x.width_mm AS w, x.height_mm AS h, x.length_m AS len, c.name AS customer, q.quote_no, NULL::text AS supplier,
         x.processed_by_id AS user_id, x.title::text AS note, 'processing_job' AS ref_type, x.id AS ref_id,
         concat_ws(' ', ${PLATE_WORDS}, c.name, q.quote_no, x.title) AS words
    FROM (SELECT j.*, COALESCE(j.completed_at, j.processed_at) AS at FROM processing_jobs j
           WHERE j.shop_id = $1 AND j.deleted_at IS NULL AND j.plate_id IS NOT NULL
             AND (j.stock_consumed OR j.status = 'completed')) x ${PLATE_JOIN}
    LEFT JOIN customers c ON c.id = x.customer_id
    LEFT JOIN quotes q ON q.id = x.quote_id`;

const SOLD_SQL = `
  SELECT 'sold' AS kind, x.id, s.sale_date AS at, 'sale' AS type, x.plate_id, NULL::uuid[] AS plate_ids, NULL::uuid[] AS movement_ids, x.quantity,
         x.width_mm AS w, x.height_mm AS h, NULL::numeric AS len, c.name AS customer, q.quote_no, NULL::text AS supplier,
         s.sold_by_id AS user_id, s.note, 'sale' AS ref_type, s.id AS ref_id,
         concat_ws(' ', ${PLATE_WORDS}, c.name, q.quote_no) AS words
    FROM sale_items x JOIN sales s ON s.id = x.sale_id AND s.deleted_at IS NULL ${PLATE_JOIN}
    LEFT JOIN customers c ON c.id = s.buyer_customer_id
    LEFT JOIN LATERAL (SELECT quote_no FROM quotes WHERE converted_sale_id = s.id AND deleted_at IS NULL LIMIT 1) q ON TRUE
   WHERE x.shop_id = $1 AND x.deleted_at IS NULL`;

/** Stoğu değiştiren öteki işler: sayım, devir, işletmeler arası çıkış, işten kalan parça, elle çıkarma. */
const OTHER_SQL = `
  SELECT 'other' AS kind, x.id, x.created_at AS at, x.type, x.plate_id, NULL::uuid[] AS plate_ids, NULL::uuid[] AS movement_ids, x.quantity,
         NULL::numeric AS w, NULL::numeric AS h, NULL::numeric AS len, c.name AS customer, NULL::text AS quote_no, NULL::text AS supplier,
         x.user_id, x.note, x.ref_type, x.ref_id, concat_ws(' ', ${PLATE_WORDS}, c.name) AS words
    FROM stock_movements x ${PLATE_JOIN}
    LEFT JOIN customers c ON c.id = x.owner_customer_id
   WHERE x.shop_id = $1 AND x.deleted_at IS NULL AND x.quantity <> 0
     AND (x.type IN ('count', 'ownership', 'transfer_out', 'depletion')
       OR (x.type = 'adjustment' AND COALESCE(x.ref_type, '') NOT IN ('purchase', '${ENTRY_REMOVED}'))
       OR (x.type = 'initial' AND x.ref_type = 'processing_job'))`;

/** Bir girişin hareketleri (aynı satırda toplananlar); `$2` satırın kimliği. */
export const ENTRY_GROUP_SQL = `SELECT g.* FROM (${entriesSql(`AND (m.created_at = (SELECT created_at FROM stock_movements WHERE id = $2)
         OR (m.ref_type = 'purchase' AND m.ref_id = (SELECT ref_id FROM stock_movements WHERE id = $2)))`)}) g WHERE $2 = ANY(g.movement_ids)`;

/** Stok geçmişi (docs/REHBER.md § 4): hangi mal ne zaman girdi, kimin işi için kesildi, kime satıldı. Tutar içermez. */
@Injectable()
export class StockHistoryService {
  constructor(private readonly ds: DataSource) {}

  async list(q: QueryStockHistoryDto): Promise<PaginatedResult<StockHistoryRow>> {
    const shopId = ShopContext.requireShopId();
    const parts = { in: entriesSql(''), cut: CUTS_SQL, sold: SOLD_SQL, other: OTHER_SQL };
    const source = (q.kind ? [parts[q.kind]] : Object.values(parts)).map((s) => `(SELECT ${COLS} FROM (${s}) b)`).join(' UNION ALL ');
    const params: unknown[] = [shopId];
    const where: string[] = [];
    const add = (sql: (n: string) => string, value: unknown) => {
      params.push(value);
      where.push(sql(`$${params.length}`));
    };
    if (q.from) add((n) => `u.at >= ${n}`, filterFrom(q.from));
    if (q.to) add((n) => `u.at <= ${n}`, filterTo(q.to));
    for (const word of foldedWords(q.search ?? '')) add((n) => `${sqlFold('u.words')} LIKE ${n}`, `%${word}%`);
    params.push(q.limit, (q.page - 1) * q.limit);
    const from = `FROM (${source}) u ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`;
    const rows: RawRow[] = await this.ds.query(
      `SELECT u.*, COUNT(*) OVER () AS total ${from} ORDER BY u.at DESC, u.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    let total = Number(rows[0]?.total ?? 0);
    if (!rows.length && q.page > 1) total = Number((await this.ds.query(`SELECT COUNT(*) AS n ${from}`, params.slice(0, -2)))[0].n);
    return buildPaginatedResult(await this.view(shopId, rows), total, q.page, q.limit);
  }

  private async view(shopId: string, rows: RawRow[]): Promise<StockHistoryRow[]> {
    if (!rows.length) return [];
    const entries = rows.filter((r) => r.kind === 'in');
    const [plates, removals] = await Promise.all([
      this.ds.manager.find(MaterialPlate, { where: { id: In([...new Set(rows.map((r) => r.plate_id))]) }, withDeleted: true }),
      this.removals(shopId, entries),
    ]);
    const userIds = [...new Set([...rows.map((r) => r.user_id), ...removals.map((r) => r.user_id)].filter((v): v is string => !!v))];
    const users: { id: string; full_name: string }[] = userIds.length
      ? await this.ds.query(`SELECT id, full_name FROM users WHERE id = ANY($1)`, [userIds])
      : [];
    const userOf = new Map(users.map((u) => [u.id, u.full_name]));
    const plateOf = new Map(plates.map((p) => [p.id, p]));
    const num = (v: string | null) => (Number(v) > 0 ? Number(v) : null);

    return rows.map((r) => {
      const plate = plateOf.get(r.plate_id);
      const quantity = Number(r.quantity);
      const mine = removals.filter((x) =>
        r.ref_type === 'purchase' ? x.ref_type === 'purchase' && x.ref_id === r.ref_id && r.plate_ids?.includes(x.plate_id) : r.movement_ids?.includes(x.ref_id),
      );
      const gone = Math.min(quantity, Math.round(mine.reduce((s, x) => s + Number(x.quantity), 0) * 100) / 100);
      const last = mine[0];
      return {
        id: r.id,
        kind: r.kind,
        day: trDay(r.at),
        at: r.at,
        plateId: r.plate_id,
        name: plate?.kindName() || 'Malzeme',
        label: labelOf(r),
        quantity,
        unit: r.kind === 'cut' && num(r.len) ? 'adet' : stockUnitOf(plate),
        widthMm: num(r.w),
        heightMm: num(r.h),
        lengthM: num(r.len),
        customer: r.customer,
        quoteNo: r.quote_no,
        supplier: r.supplier,
        by: (r.user_id && userOf.get(r.user_id)) || null,
        note: r.note,
        refType: r.ref_type,
        refId: r.ref_id,
        removed: r.kind === 'in' && gone > 0 ? { quantity: gone, by: (last.user_id && userOf.get(last.user_id)) || null, at: last.created_at } : null,
        // İşletmeler arası gelen mal karşı tarafın satışıyla aynı kalır.
        removable: r.kind === 'in' && r.type !== 'transfer_in' && gone < quantity,
      };
    });
  }

  /** Bu girişlerden sonradan silinenler, en yenisi önce. */
  private removals(shopId: string, entries: RawRow[]) {
    const movementIds = entries.flatMap((r) => r.movement_ids ?? []);
    const orders = entries.filter((r) => r.ref_type === 'purchase' && r.ref_id).map((r) => r.ref_id);
    if (!movementIds.length) return Promise.resolve([]);
    return this.ds.query(
      `SELECT ref_type, ref_id, plate_id, -quantity AS quantity, user_id, created_at FROM stock_movements
        WHERE shop_id = $1 AND deleted_at IS NULL AND type = 'adjustment' AND quantity < 0
          AND ((ref_type = '${ENTRY_REMOVED}' AND ref_id = ANY($2::uuid[])) OR (ref_type = 'purchase' AND ref_id = ANY($3::uuid[])))
        ORDER BY created_at DESC`,
      [shopId, movementIds, orders],
    ) as Promise<{ ref_type: string; ref_id: string; plate_id: string; quantity: string; user_id: string | null; created_at: Date }[]>;
  }
}

function labelOf(r: Pick<RawRow, 'kind' | 'type' | 'ref_type' | 'note'>): string {
  if (r.kind === 'cut') return 'Kesildi';
  if (r.kind === 'sold') return 'Satıldı';
  if (r.type === 'initial') return r.ref_type === 'processing_job' ? 'İşten kalan parça' : 'Girdi';
  if (r.type === 'purchase') return 'Alımla girdi';
  if (r.type === 'depletion') return 'Stoktan çıkarıldı';
  return MOVEMENT_LABELS[r.type] ?? r.type;
}
