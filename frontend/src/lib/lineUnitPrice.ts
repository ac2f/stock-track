/**
 * Alış kaleminin gerçek birim fiyatı. Birim fiyat kuruşa yuvarlanmış saklanır (0,125 → 0,13), kalem tutarı girilen fiyattan
 * hesaplanmıştır: fark yuvarlamadan geliyorsa fiyat tutardan okunur (sunucudaki `lineUnitPrice` ile aynı kural).
 */
export function lineUnitPrice(item: { quantity: number | string; unitPrice: number | string; lineTotal: number | string }): number {
  const [quantity, price, total] = [Number(item.quantity), Number(item.unitPrice), Number(item.lineTotal)];
  if (!(quantity > 0) || !Number.isFinite(total) || Math.abs(quantity * price - total) < 0.00501) return price;
  const exact = total / quantity;
  return Math.abs(exact - price) < 0.00501 ? Math.round(exact * 1e6) / 1e6 : price;
}
