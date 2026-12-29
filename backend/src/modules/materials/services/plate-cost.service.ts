import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';
import { roundMoney } from '../../../common/utils/area.util';
import { ShopContext } from '../../../common/shop/shop-context';
import { CurrencyService } from '../../currency/currency.service';
import { MaterialPlate } from '../entities/material-plate.entity';
import { lineUnitPriceSql } from '../../purchases/purchase-totals';

/** Bir malzemenin alış maliyeti (satın almalardan). */
export interface PlateCost {
  plateId: string;
  /** Ölçü birimi başına maliyet (baz para biriminde): m² / metre / adet / kg. */
  unitCost: number | null;
  unit: MeasurementType;
  /** Satın almadaki birim fiyat (tabaka / metre / adet başına), girildiği para biriminde. */
  purchaseUnitPrice: number;
  currency: string;
  purchaseDate: string;
  supplierName: string | null;
  /**
   * 'plate': bu kalemin kendi alışı (toplu alınan her tabaka dahil); 'template': aynı ürün türünün son alışı
   * (kesilip kalan parça ya da sonradan açılmış kalem için).
   */
  source: 'plate' | 'template';
}

interface PurchaseRow {
  key: string;
  unit_price: string;
  /** KDV dahil girilen alışta fiyatın KDV'siz payı (maliyete KDV girmez). */
  net_ratio: string;
  currency: string;
  purchase_date: Date;
  supplier: string | null;
  /** Alınan kalemin BUGÜNKÜ ebadı: kesildikçe küçülür, yalnız son çare. */
  width_mm: string | null;
  height_mm: string | null;
  /** Alındığı ebat: alışta yazılan parça ölçüsü, yoksa kalemin tam tabaka ebadı. */
  sheet_width_mm: string | null;
  sheet_height_mm: string | null;
}

interface TypePurchaseRow extends PurchaseRow {
  brand: string | null;
  color: string | null;
  variant: string | null;
  thickness_mm: string | null;
}

/** Maliyeti sorulan kalem (sayılar veritabanından metin gelir). */
type PlateRow = Pick<MaterialPlate, 'id' | 'templateId' | 'measurementType' | 'widthMm' | 'heightMm' | 'brand' | 'color' | 'variant' | 'thicknessMm'> & {
  defaultWidthMm: string | null;
  defaultHeightMm: string | null;
};

/** Alış satırının ortak sütunları (poi: alış kalemi, po: alış, pl: alınan kalem, sz: ebadı, s: tedarikçi). */
const ROW = `${lineUnitPriceSql('poi')} AS unit_price,
              CASE WHEN po.vat_mode = 'included' AND poi.net_amount + poi.vat_amount > 0
                   THEN poi.net_amount / (poi.net_amount + poi.vat_amount) ELSE 1 END AS net_ratio, po.currency, po.purchase_date, s.name AS supplier, pl.width_mm, pl.height_mm,
              COALESCE(poi.width_mm, sz.width_mm) AS sheet_width_mm, COALESCE(poi.height_mm, sz.height_mm) AS sheet_height_mm`;
const JOINS = `JOIN material_plates pl ON pl.id = poi.plate_id
         LEFT JOIN material_sizes sz ON sz.id = pl.size_id
         LEFT JOIN suppliers s ON s.id = po.supplier_id`;

/** Aynı türün alışları içinde bu kaleme en çok benzeyen: önce kalınlık, sonra marka, varyant, renk; eşitse en yeni. */
export function closestPurchase<T extends Pick<TypePurchaseRow, 'brand' | 'color' | 'variant' | 'thickness_mm' | 'purchase_date'>>(
  plate: Pick<MaterialPlate, 'brand' | 'color' | 'variant' | 'thicknessMm'>,
  rows: T[],
): T | undefined {
  const same = (a: unknown, b: unknown) => (a ?? '') === (b ?? '');
  const score = (r: T) =>
    (Number(r.thickness_mm ?? 0) === Number(plate.thicknessMm ?? 0) ? 8 : 0) +
    (same(r.brand, plate.brand) ? 4 : 0) +
    (same(r.variant, plate.variant) ? 2 : 0) +
    (same(r.color, plate.color) ? 1 : 0);
  return [...rows].sort((a, b) => score(b) - score(a) || +new Date(b.purchase_date) - +new Date(a.purchase_date))[0];
}

/**
 * Satın alınan malzemelerin maliyeti: satış kaleminde "kâr" bunun üzerinden
 * hesaplanır. Kalemin kendi alışı, yoksa aynı ürün türünden kaleme en çok benzeyen son alış kullanılır.
 * Tabaka alışı (tabaka başına) tabakanın ALINDIĞI ebada bölünüp m² maliyetine
 * çevrilir; döviz, alış tarihindeki kurla baz para birimine çevrilir.
 * Satın alma kaydı olmayan malzemede maliyet yoktur (kâr gösterilmez).
 */
@Injectable()
export class PlateCostService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly currency: CurrencyService,
  ) {}

  async forPlates(plateIds: string[]): Promise<Record<string, PlateCost>> {
    const ids = [...new Set(plateIds.filter(Boolean))];
    if (!ids.length) return {};
    const shopId = ShopContext.requireShopId();
    // Satılıp tükenen (silinmiş) kalemlerin maliyeti de bilinsin. Raporlar on binlerce kalem sorar: yalnız gereken
    // sütunlar okunur (varlık olarak yüklemek, bağlı türleriyle birlikte sürenin çoğunu alıyordu).
    const plates: PlateRow[] = await this.dataSource.query(
      `SELECT p.id, p.template_id AS "templateId", p.measurement_type AS "measurementType", p.width_mm AS "widthMm",
              p.height_mm AS "heightMm", p.brand, p.color, p.variant, p.thickness_mm AS "thicknessMm",
              ds.width_mm AS "defaultWidthMm", ds.height_mm AS "defaultHeightMm"
         FROM material_plates p
         LEFT JOIN material_templates t ON t.id = p.template_id
         LEFT JOIN material_sizes ds ON ds.id = t.default_size_id
        WHERE p.id = ANY($1) AND p.shop_id = $2`,
      [ids, shopId],
    );
    const byPlate = await this.ownPurchases(ids, shopId);
    // Toplu tabaka alışında alış satırı yalnız ilk tabakaya bağlıdır; ötekiler giriş hareketinden bulunur.
    const rest = plates.filter((p) => !byPlate.has(p.id)).map((p) => p.id);
    if (rest.length) for (const [id, row] of await this.batchPurchases(rest, shopId)) byPlate.set(id, row);
    const missing = plates.filter((p) => !byPlate.has(p.id) && p.templateId);
    const byTemplate = missing.length
      ? await this.typePurchases([...new Set(missing.map((p) => p.templateId))], shopId)
      : new Map<string, TypePurchaseRow[]>();

    const out: Record<string, PlateCost> = {};
    for (const p of plates) {
      const own = byPlate.get(p.id);
      const row = own ?? closestPurchase(p, byTemplate.get(p.templateId) ?? []);
      if (!row) continue;
      const unit = (p.measurementType ?? MeasurementType.AREA) as MeasurementType;
      const price = Number(row.unit_price);
      const cur = (row.currency || this.currency.baseCurrency).toUpperCase();
      const base = await this.toBase(price * Number(row.net_ratio ?? 1), cur, row.purchase_date);
      let unitCost: number | null = base;
      if (base != null && unit === MeasurementType.AREA) {
        // Alınan tabakanın alanı: alındığı ebat, bilinmiyorsa ürün türünün standart tabakası, o da yoksa bugünkü ölçü.
        const w = Number(row.sheet_width_mm ?? p.defaultWidthMm ?? row.width_mm ?? p.widthMm);
        const h = Number(row.sheet_height_mm ?? p.defaultHeightMm ?? row.height_mm ?? p.heightMm);
        const area = w > 0 && h > 0 ? (w / 1000) * (h / 1000) : 0;
        unitCost = area > 0 ? roundMoney(base / area) : null;
      }
      out[p.id] = {
        plateId: p.id,
        unitCost,
        unit,
        purchaseUnitPrice: price,
        currency: cur,
        purchaseDate: new Date(row.purchase_date).toISOString(),
        supplierName: row.supplier,
        source: own ? 'plate' : 'template',
      };
    }
    return out;
  }

  /** Kalemin alış satırına doğrudan bağlı son alışı. */
  private async ownPurchases(ids: string[], shopId: string): Promise<Map<string, PurchaseRow>> {
    const rows: PurchaseRow[] = await this.dataSource.query(
      `SELECT DISTINCT ON (poi.plate_id) poi.plate_id AS key, ${ROW}
         FROM purchase_order_items poi
         JOIN purchase_orders po ON po.id = poi.purchase_order_id AND po.deleted_at IS NULL
         ${JOINS}
        WHERE poi.plate_id = ANY($1) AND poi.shop_id = $2 AND poi.deleted_at IS NULL AND poi.unit_price > 0
        ORDER BY poi.plate_id, po.purchase_date DESC, po.created_at DESC`,
      [ids, shopId],
    );
    return new Map(rows.map((r) => [r.key, r]));
  }

  /**
   * "4 adet" alınan tabakanın 2., 3., 4. kaydı: alış satırı ilk tabakaya bağlıdır, hepsinin giriş hareketi alışı
   * gösterir. Alışta aynı türden birden çok satır varsa özellikleri aynı olan, o da eşitse stok kodu sırasında
   * bu tabakadan önce gelen en yakın satır (tabakalar satır satır, ardışık kodla açılır).
   */
  private async batchPurchases(ids: string[], shopId: string): Promise<Map<string, PurchaseRow>> {
    const rows: PurchaseRow[] = await this.dataSource.query(
      `SELECT DISTINCT ON (p.id) p.id AS key, ${ROW}
         FROM material_plates p
         JOIN stock_movements m ON m.plate_id = p.id AND m.type = 'purchase' AND m.ref_type = 'purchase' AND m.deleted_at IS NULL
         JOIN purchase_orders po ON po.id = m.ref_id AND po.deleted_at IS NULL
         JOIN purchase_order_items poi ON poi.purchase_order_id = po.id AND poi.deleted_at IS NULL AND poi.unit_price > 0
         ${JOINS}
        WHERE p.id = ANY($1) AND p.shop_id = $2 AND pl.template_id = p.template_id
        ORDER BY p.id, po.purchase_date DESC, po.created_at DESC,
                 (pl.thickness_mm IS NOT DISTINCT FROM p.thickness_mm) DESC, (pl.size_id IS NOT DISTINCT FROM p.size_id) DESC,
                 (pl.brand IS NOT DISTINCT FROM p.brand) DESC, (pl.variant IS NOT DISTINCT FROM p.variant) DESC,
                 (pl.color IS NOT DISTINCT FROM p.color) DESC, (pl.sku <= p.sku) DESC, pl.sku DESC`,
      [ids, shopId],
    );
    return new Map(rows.map((r) => [r.key, r]));
  }

  /** Ürün türü başına, her özellik takımının (kalınlık, marka, varyant, renk) son alışı. */
  private async typePurchases(templateIds: string[], shopId: string): Promise<Map<string, TypePurchaseRow[]>> {
    const rows: TypePurchaseRow[] = await this.dataSource.query(
      `SELECT DISTINCT ON (pl.template_id, pl.thickness_mm, pl.brand, pl.variant, pl.color)
              pl.template_id AS key, pl.thickness_mm, pl.brand, pl.variant, pl.color, ${ROW}
         FROM purchase_order_items poi
         JOIN purchase_orders po ON po.id = poi.purchase_order_id AND po.deleted_at IS NULL
         ${JOINS}
        WHERE pl.template_id = ANY($1) AND poi.shop_id = $2 AND poi.deleted_at IS NULL AND poi.unit_price > 0
        ORDER BY pl.template_id, pl.thickness_mm, pl.brand, pl.variant, pl.color, po.purchase_date DESC, po.created_at DESC`,
      [templateIds, shopId],
    );
    const out = new Map<string, TypePurchaseRow[]>();
    for (const r of rows) out.set(r.key, [...(out.get(r.key) ?? []), r]);
    return out;
  }

  private async toBase(amount: number, from: string, at: Date): Promise<number | null> {
    if (from === this.currency.baseCurrency.toUpperCase()) return amount;
    try {
      return roundMoney(await this.currency.toBase(amount, from, new Date(at)));
    } catch {
      try {
        // O tarihten önce kur yoksa son kur.
        return roundMoney(await this.currency.toBase(amount, from));
      } catch {
        return null;
      }
    }
  }
}
