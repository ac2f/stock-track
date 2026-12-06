/**
 * Ürün adı (beyaz etiket) — eşzamanlı okunan kodlar için bellekteki son değer (belge üreticileri, bildirim
 * başlıkları). BrandingService açılışta ve ayar değişince günceller.
 */
export const DEFAULT_PRODUCT_NAME = 'StockTrack';

let current = DEFAULT_PRODUCT_NAME;

export function productName(): string {
  return current;
}

export function setProductName(name: string | null | undefined): void {
  current = (name ?? '').trim() || DEFAULT_PRODUCT_NAME;
}
