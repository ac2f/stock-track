/**
 * Satılan malzemenin stok kaynağı.
 * - BUSINESS              → işletmenin kendi stoğu (stoktan düşülür).
 * - CONSIGNMENT_TRACKED   → sahibine ait, sistemde takip edilen konsinye stok (o sahibin stoğundan düşülür).
 * - THIRD_PARTY_UNTRACKED → sahibine ait ama stoğu takip edilmeyen malzeme (stok hareketi yok, sadece kayıt).
 */
export enum SaleStockSource {
  BUSINESS = 'business',
  CONSIGNMENT_TRACKED = 'consignment_tracked',
  THIRD_PARTY_UNTRACKED = 'third_party_untracked',
}

/**
 * Üçüncü kişinin malzemesi satıldığında sahibe yansıyan tutarın belirlenme yöntemi.
 * - MANUAL_AMOUNT      → sahibe verilecek tutar elle girilir.
 * - COMMISSION_PERCENT → işletme komisyon yüzdesini alır; kalanı sahibe yansır.
 */
export enum OwnerSettlementType {
  MANUAL_AMOUNT = 'manual_amount',
  COMMISSION_PERCENT = 'commission_percent',
}

/**
 * Kalemin malının kaynağı; stoksuz (plakasız) kalemde yalnız "müşterinin stokta kayıtlı olmayan malı" anlamlıdır,
 * öteki değerler yok sayılır. null: serbest kalem, tümü işletmenin geliri.
 */
export function lineStockSource(line: { plateId?: string | null; stockSource?: SaleStockSource | null }): SaleStockSource | null {
  if (line.plateId) return line.stockSource ?? SaleStockSource.BUSINESS;
  return line.stockSource === SaleStockSource.THIRD_PARTY_UNTRACKED ? line.stockSource : null;
}

/** Satılan mal bir müşterinin mi: sahibine pay yazılır. */
export function isOwnersLine(line: { plateId?: string | null; stockSource?: SaleStockSource | null }): boolean {
  const source = lineStockSource(line);
  return source != null && source !== SaleStockSource.BUSINESS;
}
