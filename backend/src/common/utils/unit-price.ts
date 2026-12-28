import { roundMoney } from './area.util';

/**
 * Kalemin gerçek birim fiyatı. Birim fiyat sütunu kuruşa yuvarlar (0,125 → 0,13), tutar ise girilen fiyattan hesaplanmıştır
 * (1000 × 0,125 = 125): fark yuvarlamadan geliyorsa fiyat tutardan okunur. Yoksa her yeniden hesap tutarı değiştirirdi:
 * 125 ₺'ye onaylanan teklif satışa 130 ₺ olarak dönüyordu.
 */
export function exactUnitPrice(measure: unknown, unitPrice: unknown, lineTotal: unknown): number {
  const [m, price, total] = [Number(measure), Number(unitPrice), Number(lineTotal)];
  if (!(m > 0) || !Number.isFinite(total) || roundMoney(m * price) === total) return price;
  const exact = total / m;
  if (Math.abs(exact - price) >= 0.00501) return price;
  // Tutarı veren en kısa fiyat: 0,125 ya da 83,333.
  for (let digits = 3; digits < 6; digits++) {
    const short = Math.round(exact * 10 ** digits) / 10 ** digits;
    if (roundMoney(m * short) === total) return short;
  }
  return Math.round(exact * 1e6) / 1e6;
}

/** Yazılarda birim fiyat: en az iki, gerekirse dört hane (0,125). */
export const unitPriceFormat = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
