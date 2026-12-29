import type { EntityManager } from 'typeorm';

/** Aynı tabaka takımı: tür, marka, renk, alt tür, kalınlık, tam tabaka ebadı. */
const sheetGroup = (a: string) => `CONCAT_WS('|', ${a}.template_id, COALESCE(${a}.brand_id::text, ${a}.brand, ''),
       COALESCE(${a}.color_id::text, ${a}.color, ''), COALESCE(${a}.variant, ''), COALESCE(${a}.thickness_mm::text, ''), COALESCE(${a}.size_id::text, ''))`;

/** Kaydın kaç tam tabaka (öteki malzemede kaç birim) ettiği. */
const SHEETS_LEFT = `CASE WHEN p.deleted_at IS NOT NULL THEN 0
              WHEN p.measurement_type = 'area' THEN p.quantity_in_stock * COALESCE(LEAST(1, p.width_mm * p.height_mm
                   / NULLIF(COALESCE(sz.width_mm * sz.height_mm, ds.width_mm * ds.height_mm), 0)), 1)
              ELSE p.quantity_in_stock END`;

/**
 * Sipariş seviyesinin altına düşen kalemler ($1: dükkân).
 *
 * Tabakada her kayıt tek bir fiziksel tabakadır (adet hep 1): kayıt başına bakılırsa 4 tabaka dururken "seviye 2"
 * dört ayrı uyarı verirdi. Bu yüzden aynı tabakalar (tür, marka, renk, alt tür, kalınlık, ebat) birlikte sayılır;
 * takımın seviyesi, içindeki en yüksek seviyedir. Öteki malzemede kayıt = kalem.
 *
 * Son tabaka da kullanılınca kayıt stoktan kalkar (en/boy 0); yalnız duranlara bakılırsa uyarı tam stok bittiğinde
 * kaybolurdu. Kesilmiş tabaka alanı kadar sayılır: yarısı kalan 0,5 tabakadır (tam ebadı bilinmiyorsa 1). Bu yüzden son 30 günde tükenen tabaka 0 adetle takımda sayılır; elle silinen sayılmaz.
 */
export const LOW_STOCK_SQL = `
  SELECT g.id, round(g.qty, 2) AS qty, g.reorder FROM (
  SELECT (ARRAY_AGG(p.id ORDER BY (p.reorder_level IS NULL), COALESCE(p.width_mm, 0) * COALESCE(p.height_mm, 0) DESC, p.id))[1] AS id,
         SUM(${SHEETS_LEFT}) AS qty, MAX(p.reorder_level) AS reorder
    FROM material_plates p
    LEFT JOIN material_sizes sz ON sz.id = p.size_id
    LEFT JOIN material_templates tp ON tp.id = p.template_id
    LEFT JOIN material_sizes ds ON ds.id = tp.default_size_id
   WHERE p.shop_id = $1
     AND ((p.deleted_at IS NULL AND p.is_active)
          OR (p.measurement_type = 'area' AND (p.width_mm = 0 OR p.height_mm = 0) AND p.deleted_at > now() - interval '30 days'))
   GROUP BY CASE WHEN p.measurement_type = 'area'
                 THEN ${sheetGroup('p')}
                 ELSE p.id::text END
  HAVING MAX(p.reorder_level) IS NOT NULL) g
  WHERE round(g.qty, 2) <= g.reorder`;

export interface LowStockRow {
  id: string;
  qty: string;
  reorder: string;
}

/**
 * Bir tabakada değişen uyarı seviyesini takımın seviyesi olan öteki tabakalarına da yazar. Takımın seviyesi en yüksek
 * olandır: kesilmiş ya da tükenmiş (ekranda düzeltilemeyen) tabakada eskisi kalırsa düşürülen seviye işe yaramıyordu.
 */
export async function spreadReorderLevel(manager: Pick<EntityManager, 'query'>, plateId: string, level: number | null): Promise<void> {
  await manager.query(
    // (kimlik sırasıyla kilitlenir: toplu düzenlemede aynı takım birkaç istekle aynı anda güncellenir)
    `UPDATE material_plates SET reorder_level = $2, updated_at = now() WHERE id IN (
     SELECT o.id FROM material_plates o JOIN material_plates p ON p.id = $1
      WHERE p.measurement_type = 'area' AND o.measurement_type = 'area' AND o.shop_id = p.shop_id
        AND o.id <> p.id AND o.reorder_level IS NOT NULL AND o.reorder_level IS DISTINCT FROM $2::numeric
        AND ${sheetGroup('o')} = ${sheetGroup('p')} ORDER BY o.id FOR UPDATE OF o)`,
    [plateId, level],
  );
}
