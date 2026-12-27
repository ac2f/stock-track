import type { EntityManager } from 'typeorm';

/** Aynı tabaka takımı: tür, marka, renk, alt tür, kalınlık, tam tabaka ebadı. */
const sheetGroup = (a: string) => `CONCAT_WS('|', ${a}.template_id, COALESCE(${a}.brand_id::text, ${a}.brand, ''),
       COALESCE(${a}.color_id::text, ${a}.color, ''), COALESCE(${a}.variant, ''), COALESCE(${a}.thickness_mm::text, ''), COALESCE(${a}.size_id::text, ''))`;

/**
 * Sipariş seviyesinin altına düşen kalemler ($1: dükkân).
 *
 * Tabakada her kayıt tek bir fiziksel tabakadır (adet hep 1): kayıt başına bakılırsa 4 tabaka dururken "seviye 2"
 * dört ayrı uyarı verirdi. Bu yüzden aynı tabakalar (tür, marka, renk, alt tür, kalınlık, ebat) birlikte sayılır;
 * takımın seviyesi, içindeki en yüksek seviyedir. Öteki malzemede kayıt = kalem.
 *
 * Son tabaka da kullanılınca kayıt stoktan kalkar (en/boy 0); yalnız duranlara bakılırsa uyarı tam stok bittiğinde
 * kaybolurdu. Bu yüzden son 30 günde tükenen tabaka 0 adetle takımda sayılır; elle silinen sayılmaz.
 */
export const LOW_STOCK_SQL = `
  SELECT (ARRAY_AGG(p.id ORDER BY (p.reorder_level IS NULL), COALESCE(p.width_mm, 0) * COALESCE(p.height_mm, 0) DESC, p.id))[1] AS id,
         SUM(CASE WHEN p.deleted_at IS NULL THEN p.quantity_in_stock ELSE 0 END) AS qty, MAX(p.reorder_level) AS reorder
    FROM material_plates p
   WHERE p.shop_id = $1
     AND ((p.deleted_at IS NULL AND p.is_active)
          OR (p.measurement_type = 'area' AND (p.width_mm = 0 OR p.height_mm = 0) AND p.deleted_at > now() - interval '30 days'))
   GROUP BY CASE WHEN p.measurement_type = 'area'
                 THEN ${sheetGroup('p')}
                 ELSE p.id::text END
  HAVING MAX(p.reorder_level) IS NOT NULL AND SUM(CASE WHEN p.deleted_at IS NULL THEN p.quantity_in_stock ELSE 0 END) <= MAX(p.reorder_level)`;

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
