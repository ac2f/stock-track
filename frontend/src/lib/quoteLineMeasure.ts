import { formatNumber } from './format';

export interface QuoteLineMeasure {
  unit: string;
  value: number;
  minimum?: boolean;
}

interface Line {
  quantity: number;
  widthMm?: number | null;
  heightMm?: number | null;
  /** null → işletme ölçüyü belgede göstermiyor. */
  measure?: QuoteLineMeasure | null;
}

const UNIT: Record<string, string> = { area: 'm²', length: 'm', piece: 'adet', time: 'saat', weight: 'kg' };

/** Müşterinin gördüğü ölçü; birim fiyatla çarpılınca tutarı verir: "1500×1200 mm · 2 adet · 3,6 m²", "12 m", "1,5 saat". */
export function quoteLineMeasureText(it: Line): string {
  const sized = it.widthMm && it.heightMm;
  if (it.measure === null) return sized ? `${formatNumber(it.widthMm, 0)}×${formatNumber(it.heightMm, 0)} mm` : '';
  const m = it.measure ?? { unit: 'piece', value: it.quantity };
  return [
    sized ? `${formatNumber(it.widthMm, 0)}×${formatNumber(it.heightMm, 0)} mm` : '',
    sized && m.unit === 'area' ? `${formatNumber(it.quantity, 2)} adet` : '',
    `${formatNumber(m.value, 4)} ${UNIT[m.unit] ?? m.unit}${m.minimum ? ' (asgari)' : ''}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Birim fiyatın yanına: " / m²" (adette boş). */
export function perUnitText(it: Line): string {
  const unit = it.measure?.unit ?? 'piece';
  return unit === 'piece' ? '' : ` / ${UNIT[unit] ?? unit}`;
}
