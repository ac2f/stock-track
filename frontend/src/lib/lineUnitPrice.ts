/**
 * Alış kaleminin gerçek birim fiyatı. Birim fiyat kuruşa yuvarlanmış saklanır (0,125 → 0,13), kalem tutarı girilen fiyattan
 * hesaplanmıştır: fark yuvarlamadan geliyorsa fiyat tutardan okunur (sunucudaki `lineUnitPrice` ile aynı kural).
 */
export function lineUnitPrice(item: { quantity: number | string; unitPrice: number | string; lineTotal: number | string }): number {
  const [quantity, price, total] = [Number(item.quantity), Number(item.unitPrice), Number(item.lineTotal)];
  if (!(quantity > 0) || !Number.isFinite(total) || Math.abs(quantity * price - total) < 0.00501) return price;
  const exact = total / quantity;
  if (Math.abs(exact - price) >= 0.00501) return price;
  // Tutarı veren en kısa fiyat: 0,125 ya da 83,333.
  for (let digits = 3; digits < 6; digits++) {
    const short = Math.round(exact * 10 ** digits) / 10 ** digits;
    if (Math.abs(quantity * short - total) < 0.00499) return short;
  }
  return Math.round(exact * 1e6) / 1e6;
}
