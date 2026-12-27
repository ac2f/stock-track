import { Injectable } from "@nestjs/common";
import { InjectDataSource } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import { ShopContext } from "../../../common/shop/shop-context";
import { PlatesService } from "./plates.service";
import { trDay } from '../../../common/utils/tr-day.util';

/** Parça (W×H) bir tabakaya (w×h) sığar mı — döndürerek de. */
export function fitsSheet(w: number, h: number, needW: number, needH: number): boolean {
  if (!(w > 0 && h > 0 && needW > 0 && needH > 0)) return false;
  return (w >= needW && h >= needH) || (w >= needH && h >= needW);
}

/**
 * Önerilen alış miktarı: stok, sipariş seviyesinin iki katına tamamlanır
 * (en az 1). Seviye 0 ise 1 adet önerilir.
 */
export function suggestQty(qty: number, reorder: number): number {
  const target = Math.max(reorder * 2, reorder + 1, 1);
  return Math.max(1, Math.ceil(target - Math.max(0, qty)));
}

export interface OffcutCandidate {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
  /** İşletmenin kendi stoğu. */
  businessQty: number;
  /** İstenen müşterinin bu kalemdeki kendi (konsinye) stoğu. */
  customerQty: number;
  /** Tabakadan parça çıkınca kalan oran (0–1); küçük olan iyi. */
  wasteRatio: number;
  /** Görünen adı kurmak için kalem (ölçü + tür). */
  plate?: unknown;
}

/** Adayları fireye göre sıralar (az fire önce); sığmayanlar elenir. */
export function rankOffcuts<T extends { widthMm: number; heightMm: number }>(
  rows: T[],
  needW: number,
  needH: number,
  limit = 5,
): (T & { wasteRatio: number })[] {
  const need = needW * needH;
  return rows
    .filter((r) => fitsSheet(r.widthMm, r.heightMm, needW, needH))
    .map((r) => ({ ...r, wasteRatio: Math.max(0, 1 - need / (r.widthMm * r.heightMm)) }))
    .sort((a, b) => a.wasteRatio - b.wasteRatio)
    .slice(0, limit);
}

export interface ReorderLine {
  plateId: string;
  name: string;
  /** Görünen adı kurmak için kalem (ölçü + tür). */
  plate?: unknown;
  sku: string | null;
  quantityInStock: number;
  reorderLevel: number;
  suggestedQty: number;
  lastUnitPrice: number | null;
  lastPurchaseDate: string | null;
}

export interface ReorderGroup {
  supplier: { id: string; name: string; phone: string | null } | null;
  lines: ReorderLine[];
  estimatedTotal: number;
}

@Injectable()
export class PlateSuggestService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly platesService: PlatesService,
  ) {}

  /**
   * Artık eşleştirme: aynı ürün türünden (kaynak kalem verildiyse aynı
   * kalınlık/renkte), parçanın sığdığı ve kaynaktan KÜÇÜK stoktaki tabakalar —
   * az fireli önce. İşletme stoğu ya da müşterinin kendi stoğu sayılır.
   */
  async offcutMatch(opts: {
    templateId?: string;
    plateId?: string;
    widthMm: number;
    heightMm: number;
    customerId?: string;
  }): Promise<OffcutCandidate[]> {
    const shopId = ShopContext.requireShopId();
    let templateId = opts.templateId ?? null;
    let source: { thickness: number | null; colorId: string | null; area: number } | null = null;
    if (opts.plateId) {
      const [row]: { template_id: string; thickness_mm: string | null; color_id: string | null; w: string | null; h: string | null }[] =
        await this.dataSource.query(
          `SELECT p.template_id, p.thickness_mm, p.color_id,
                  COALESCE(p.width_mm, ds.width_mm) AS w, COALESCE(p.height_mm, ds.height_mm) AS h
             FROM material_plates p
             JOIN material_templates t ON t.id = p.template_id
             LEFT JOIN material_sizes ds ON ds.id = t.default_size_id
            WHERE p.id = $1 AND p.shop_id = $2 AND p.deleted_at IS NULL`,
          [opts.plateId, shopId],
        );
      if (!row) return [];
      templateId = row.template_id;
      source = {
        thickness: row.thickness_mm != null ? Number(row.thickness_mm) : null,
        colorId: row.color_id,
        area: Number(row.w ?? 0) * Number(row.h ?? 0),
      };
    }
    if (!templateId) return [];
    const params: unknown[] = [shopId, templateId, opts.customerId ?? null];
    let extra = "";
    if (source) {
      params.push(opts.plateId);
      extra += ` AND p.id <> $${params.length}`;
      if (source.thickness != null) {
        params.push(source.thickness);
        extra += ` AND ROUND(p.thickness_mm::numeric, 2) = ROUND(CAST($${params.length} AS numeric), 2)`;
      }
      if (source.colorId) {
        params.push(source.colorId);
        extra += ` AND p.color_id = $${params.length}`;
      }
    }
    const rows: { id: string; w: string; h: string; biz: string; own: string }[] = await this.dataSource.query(
      `SELECT p.id, COALESCE(p.width_mm, ds.width_mm) AS w, COALESCE(p.height_mm, ds.height_mm) AS h,
              p.quantity_in_stock AS biz,
              COALESCE((SELECT SUM(sl.quantity) FROM stock_levels sl
                         WHERE sl.plate_id = p.id AND $3::uuid IS NOT NULL
                           AND sl.owner_customer_id = $3::uuid
                           AND sl.quantity > 0 AND sl.deleted_at IS NULL), 0) AS own
         FROM material_plates p
         JOIN material_templates t ON t.id = p.template_id
         LEFT JOIN material_sizes ds ON ds.id = t.default_size_id
        WHERE p.shop_id = $1 AND p.deleted_at IS NULL AND p.is_active
          AND p.template_id = $2 AND p.measurement_type = 'area'${extra}`,
      params,
    );
    const pool = rows
      .map((r) => ({
        id: r.id,
        widthMm: Number(r.w ?? 0),
        heightMm: Number(r.h ?? 0),
        businessQty: Number(r.biz ?? 0),
        customerQty: Number(r.own ?? 0),
      }))
      .filter((r) => r.businessQty > 0 || r.customerQty > 0)
      .filter((r) => !source || source.area <= 0 || r.widthMm * r.heightMm < source.area);
    const ranked = rankOffcuts(pool, opts.widthMm, opts.heightMm);
    if (!ranked.length) return [];
    const plates = await this.platesService.findMany(ranked.map((r) => r.id));
    return ranked.map((r) => ({ ...r, name: plates.get(r.id)?.name ?? "", plate: plates.get(r.id) }));
  }

  /**
   * Satın alma önerisi: sipariş seviyesinin altına düşen kalemler, son alındığı
   * tedarikçiye göre gruplu; son alış fiyatıyla tahmini tutar.
   */
  async reorderSuggestions(): Promise<ReorderGroup[]> {
    const shopId = ShopContext.requireShopId();
    const rows: {
      id: string;
      sku: string | null;
      qty: string;
      reorder: string;
      supplier_id: string | null;
      supplier_name: string | null;
      supplier_phone: string | null;
      unit_price: string | null;
      purchase_date: Date | string | null;
    }[] = await this.dataSource.query(
      `SELECT p.id, p.sku, p.quantity_in_stock AS qty, p.reorder_level AS reorder,
              lp.supplier_id, lp.supplier_name, lp.supplier_phone, lp.unit_price, lp.purchase_date
         FROM material_plates p
         LEFT JOIN LATERAL (
           SELECT s.id AS supplier_id, s.name AS supplier_name, s.phone AS supplier_phone,
                  i.unit_price, o.purchase_date
             FROM purchase_order_items i
             JOIN purchase_orders o ON o.id = i.purchase_order_id AND o.deleted_at IS NULL
             JOIN suppliers s ON s.id = o.supplier_id
             JOIN material_plates ip ON ip.id = i.plate_id
            WHERE i.deleted_at IS NULL AND o.shop_id = p.shop_id
              -- tabaka alımı her seferinde yeni kalem açar: aynı tür/renk/kalınlıktaki alım da sayılır
              AND (i.plate_id = p.id OR (ip.template_id = p.template_id
                   AND ip.color_id IS NOT DISTINCT FROM p.color_id
                   AND ip.thickness_mm IS NOT DISTINCT FROM p.thickness_mm))
            ORDER BY (i.plate_id = p.id) DESC, o.purchase_date DESC
            LIMIT 1
         ) lp ON TRUE
        WHERE p.shop_id = $1 AND p.deleted_at IS NULL AND p.is_active
          AND p.reorder_level IS NOT NULL
          AND p.quantity_in_stock <= p.reorder_level`,
      [shopId],
    );
    if (!rows.length) return [];
    const plates = await this.platesService.findMany(rows.map((r) => r.id));
    const groups = new Map<string, ReorderGroup>();
    for (const r of rows) {
      const key = r.supplier_id ?? "";
      let g = groups.get(key);
      if (!g) {
        g = {
          supplier: r.supplier_id
            ? { id: r.supplier_id, name: r.supplier_name ?? "", phone: r.supplier_phone }
            : null,
          lines: [],
          estimatedTotal: 0,
        };
        groups.set(key, g);
      }
      const qty = Number(r.qty);
      const reorder = Number(r.reorder);
      const suggested = suggestQty(qty, reorder);
      const price = r.unit_price != null ? Number(r.unit_price) : null;
      g.lines.push({
        plateId: r.id,
        name: plates.get(r.id)?.name ?? "",
        plate: plates.get(r.id),
        sku: r.sku,
        quantityInStock: qty,
        reorderLevel: reorder,
        suggestedQty: suggested,
        lastUnitPrice: price,
        lastPurchaseDate: r.purchase_date
          ? trDay(r.purchase_date)
          : null,
      });
      if (price != null) g.estimatedTotal = Math.round((g.estimatedTotal + price * suggested) * 100) / 100;
    }
    // Tedarikçisi bilinenler önce (ada göre), bilinmeyen en sonda.
    return [...groups.values()].sort((a, b) => {
      if (!a.supplier) return 1;
      if (!b.supplier) return -1;
      return a.supplier.name.localeCompare(b.supplier.name, "tr");
    });
  }
}
