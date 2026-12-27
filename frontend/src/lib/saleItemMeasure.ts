import { formatNumber } from './format';

const UNIT: Record<string, string> = { area: 'm²', length: 'm', piece: 'adet', weight: 'kg', time: 'saat' };

interface SaleLine {
  quantity: number | string;
  widthMm?: number | string | null;
  heightMm?: number | string | null;
  unitPrice?: number | string;
  lineTotal?: number | string;
  billingUnit?: string | null;
  plate?: { measurementType?: string } | null;
}

/**
 * Satış kaleminin ölçüsü, birim fiyatın biriminde: "3 adet · 0,0675 m²", "12 m", taneyle satılan levhada "1 adet".
 * Asgariyle faturalanan kalemde ölçü tutardan bulunur (sunucudaki `billedMeasureOf` ile aynı kural).
 */
export function saleItemMeasureText(it: SaleLine): string {
  const unit = it.billingUnit ?? it.plate?.measurementType ?? 'piece';
  const qty = Number(it.quantity) || 0;
  const area = unit === 'area' ? ((Number(it.widthMm) || 0) * (Number(it.heightMm) || 0) * qty) / 1e6 : 0;
  const measured = area || qty;
  const price = Number(it.unitPrice) || 0;
  const total = Number(it.lineTotal) || 0;
  const minimum = price > 0 && total - measured * price > 0.01 + measured * 0.005;
  const text = `${formatNumber(minimum ? total / price : measured, 4)} ${UNIT[unit] ?? unit}${minimum ? ' (asgari)' : ''}`;
  return area ? `${formatNumber(qty)} adet · ${text}` : text;
}
