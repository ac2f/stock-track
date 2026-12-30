/**
 * Müşteriye giden belgede ne kadar ayrıntı yazılır:
 *  - total   → ebat, adet ve toplam (m² / metre / süre ve birim fiyat yazılmaz),
 *  - measure → ölçü ve toplam (birim fiyat yazılmaz),
 *  - full    → ölçü × birim fiyat = toplam.
 */
export const DOC_DETAILS = ['total', 'measure', 'full'] as const;
export type DocDetail = (typeof DOC_DETAILS)[number];

export const docDetailOf = (v: unknown, fallback: DocDetail): DocDetail =>
  DOC_DETAILS.includes(v as DocDetail) ? (v as DocDetail) : fallback;

/** "Pleksi 1500×1200 mm 1,8 m² × 2.400 TRY/m²": kayıtlı açıklamadan birim fiyatı (ve ölçüyü) ayıklar. */
export function maskDetailText(text: string, detail: DocDetail): string {
  if (detail === 'full') return text;
  const noPrice = text.replace(/ × \d[\d.,]* [A-Z]{3}(?:\/(?:m²|m|kg|dk|saat|adet))?(?=$|[\s;])/g, '');
  if (detail === 'measure') return noPrice;
  return noPrice.replace(/ \d[\d.,]* (?:m²|m|kg|dk|saat)(?: \(asgari\))?(?=$|[\s;])/g, '');
}

/** Toplam fiyatlı teklifin kalemi: müşteriye fiyat hiç gitmez. */
export const withoutPrices = <T extends object>(it: T) => ({ ...it, unitPrice: null, lineTotal: null, strategyCode: null });

/** Müşterinin gördüğü teklif kalemi: düzeyin göstermediği ölçü ve birim fiyat gönderilmez. */
export function maskQuoteItem<T extends { quantity: number; unitPrice: number; measure?: { unit: string; value: number } | null }>(
  it: T,
  detail: DocDetail,
): Omit<T, 'unitPrice' | 'measure'> & { unitPrice: number | null; measure: T['measure'] | null } {
  if (detail === 'full') return { ...it, measure: it.measure ?? null };
  if (detail === 'measure') return { ...it, unitPrice: null, measure: it.measure ?? null };
  const unit = it.measure?.unit;
  const measure = unit === 'area' ? { unit: 'piece', value: it.quantity } : unit === 'piece' ? it.measure : null;
  const hidden = 'lengthMeters' in it ? { lengthMeters: null, durationMinutes: null } : {};
  return { ...it, ...hidden, ...(measure ? {} : { quantity: 1 }), unitPrice: null, measure: measure ?? null };
}
