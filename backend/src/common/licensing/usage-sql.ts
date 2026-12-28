import { QuoteStatus } from '../enums/quote-status.enum';

/**
 * Kullanım limitlerinin SAYIM TANIMLARI — tek yer (docs/LISANSLAMA.md › Kullanım limitleri).
 * Ham SQL'dir: ShopContext süzgeci uygulanmaz; her sorgu `shop_id` koşulunu kendisi yazar (limits.service.ts).
 * Tablo takma adı her zaman `t`.
 */

/** Aktif stok kalemi: silinmemiş ve etkin stok satırı (tabakada her fiziksel tabaka bir kalem). */
export const STOCK_ITEM_SQL = {
  table: 'material_plates',
  where: `t.deleted_at IS NULL AND t.is_active`,
} as const;

/** Bekleyen teklif sayılan durumlar: kabul/ret/dönüşmüş/süresi geçmiş (expired) sayılmaz. */
export const PENDING_QUOTE_STATUSES: readonly QuoteStatus[] = [QuoteStatus.DRAFT, QuoteStatus.SENT];

/** Bekleyen teklif: taslak/gönderilmiş VE geçerlilik tarihi geçmemiş (tarih yoksa süresiz bekler). */
export const PENDING_QUOTE_SQL = {
  table: 'quotes',
  where: `t.deleted_at IS NULL AND t.status IN (${PENDING_QUOTE_STATUSES.map((s) => `'${s}'`).join(', ')})
    AND (t.valid_until IS NULL OR t.valid_until >= now())`,
} as const;

/** Aktif cari müşteri: silinmemiş, pasif olmayan ve anonimleştirilmemiş (KVKK silme) cari. */
export const ACTIVE_CUSTOMER_SQL = {
  table: 'customers',
  where: `t.deleted_at IS NULL AND t.is_active AND t.anonymized_at IS NULL`,
} as const;

/** Fiyat stratejisi: silinmemiş (kendi oluşturduğu ve kopya aldığı). */
export const PRICE_STRATEGY_SQL = {
  table: 'price_strategies',
  where: `t.deleted_at IS NULL`,
} as const;

/**
 * Vitrinde öne çıkarılan öğe: silinmemiş, etkin ve süresi dolmamış (bitiş tarihi yoksa süresiz). Limit ŞUBE BAŞINA
 * uygulandığı için sayım dükkân bazında yapılır (limits.service.ts); tablo ham SQL ile okunur (dükkân süzgeci yok).
 */
export const SHOWCASE_FEATURED_SQL = {
  table: 'shop_showcase_items',
  where: `t.deleted_at IS NULL AND t.is_active AND (t.ends_at IS NULL OR t.ends_at > now())`,
} as const;
