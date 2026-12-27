/**
 * Sipariş seviyesinin altına düşen kalemler ($1: dükkân).
 *
 * Tabakada her kayıt tek bir fiziksel tabakadır (adet hep 1): kayıt başına bakılırsa 4 tabaka dururken "seviye 2"
 * dört ayrı uyarı verirdi. Bu yüzden aynı tabakalar (tür, marka, renk, alt tür, kalınlık, ebat) birlikte sayılır;
 * takımın seviyesi, içindeki en yüksek seviyedir. Öteki malzemede kayıt = kalem.
 */
export const LOW_STOCK_SQL = `
  SELECT (ARRAY_AGG(p.id ORDER BY (p.reorder_level IS NULL), COALESCE(p.width_mm, 0) * COALESCE(p.height_mm, 0) DESC, p.id))[1] AS id,
         SUM(p.quantity_in_stock) AS qty, MAX(p.reorder_level) AS reorder
    FROM material_plates p
   WHERE p.shop_id = $1 AND p.deleted_at IS NULL AND p.is_active
   GROUP BY CASE WHEN p.measurement_type = 'area'
                 THEN CONCAT_WS('|', p.template_id, COALESCE(p.brand_id::text, p.brand, ''), COALESCE(p.color_id::text, p.color, ''),
                                COALESCE(p.variant, ''), COALESCE(p.thickness_mm::text, ''), COALESCE(p.size_id::text, ''))
                 ELSE p.id::text END
  HAVING MAX(p.reorder_level) IS NOT NULL AND SUM(p.quantity_in_stock) <= MAX(p.reorder_level)`;

export interface LowStockRow {
  id: string;
  qty: string;
  reorder: string;
}
