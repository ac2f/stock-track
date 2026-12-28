import { MeasurementType } from '../../common/enums/measurement-type.enum';
import { QuoteLineKind } from '../../common/enums/quote-status.enum';
import { computeQuantityValue } from '../processing/processing-calc.util';
import type { QuoteItem } from './entities/quote-item.entity';

type Num = number | string | null;

export interface QuoteMeasureInput {
  lineKind: string;
  quantity: number | string;
  billingUnit?: string | null;
  widthMm?: Num;
  heightMm?: Num;
  lengthMeters?: Num;
  durationMinutes?: Num;
  billedMeasure?: Num;
}

export interface QuoteLineMeasure {
  unit: MeasurementType;
  value: number;
  minimum?: boolean;
}

const orNull = (v?: Num): number | null => (v != null ? Number(v) : null);

/**
 * Müşteriye yazılan ölçü: ölçü × birim fiyat = tutar tutmalı. Yazdırılan teklif, paylaşılan bağlantı ve müşteri
 * paneli aynı kuralı kullanır.
 */
export function quoteLineMeasure(it: QuoteMeasureInput): QuoteLineMeasure {
  const unit = (it.billingUnit as MeasurementType | null | undefined) ?? MeasurementType.PIECE;
  // Asgari fiyatlandırmayla faturalanan ölçü (tutar bunun üzerinden).
  if (it.billedMeasure != null && it.lineKind !== QuoteLineKind.SERVICE) {
    return { unit, value: Number(it.billedMeasure), minimum: true };
  }
  // Hizmet kaleminde miktar doğrudan hizmetin birimindedir (metre, adet, m², saat).
  if (it.lineKind === QuoteLineKind.SERVICE) return { unit, value: Number(it.quantity) };
  try {
    const value = computeQuantityValue({
      billingUnit: unit,
      quantity: Number(it.quantity),
      widthMm: orNull(it.widthMm),
      heightMm: orNull(it.heightMm),
      lengthMeters: orNull(it.lengthMeters),
      durationMinutes: orNull(it.durationMinutes),
    });
    return { unit, value };
  } catch {
    // Ölçü hesaplanamazsa adet bazına düş.
    return { unit: MeasurementType.PIECE, value: Number(it.quantity) };
  }
}

/** Satış kalemindeki miktarın birimi: ruloda metre, tabakada tabaka sayısı. */
export function saleQuantityUnit(billingUnit?: unknown): string {
  return billingUnit === MeasurementType.LENGTH ? 'm' : billingUnit === MeasurementType.WEIGHT ? 'kg' : 'adet';
}

/** İş satırı (ham sorgu): sütunlar `JOB_QTY_COLS` ile okunur. */
export const JOB_QTY_COLS = `j.billing_unit AS qty_basis, j.length_m AS qty_length, j.plate_id AS qty_plate, j.quantity_value AS qty_value`;

const SERVICE_UNIT: Record<string, string> = { area: 'm²', length: 'm', time: 'saat', weight: 'kg' };

/** İşteki `quantity` sayısının birimi: malzemesiz (hizmet) işte hizmetin birimi, boyu ayrı yazılmamış rulo işinde metre. */
export function jobQuantityUnit(j: Record<string, unknown>): string {
  const unit = String(j.qty_basis ?? '');
  if (!j.qty_plate && Number(j.quantity) === Number(j.qty_value)) return SERVICE_UNIT[unit] ?? 'adet';
  return unit === 'length' && j.qty_length != null ? 'adet' : saleQuantityUnit(unit);
}

/** Teklif kaleminin fiyatlanan ölçüsü (birim fiyatla çarpılan miktar); teklif hesabıyla aynı kural. */
export function pricedMeasure(it: Pick<QuoteItem, 'lineKind' | 'quantity' | 'billingUnit' | 'widthMm' | 'heightMm' | 'lengthMeters' | 'durationMinutes' | 'billedMeasure'>): number {
  if (it.lineKind === QuoteLineKind.SERVICE) return Number(it.quantity);
  if (it.billedMeasure != null) return Number(it.billedMeasure);
  const unit = it.billingUnit ?? MeasurementType.AREA;
  if (unit === MeasurementType.AREA && (it.widthMm == null || it.heightMm == null)) return Number(it.quantity);
  if (unit === MeasurementType.LENGTH && it.lengthMeters == null) return Number(it.quantity);
  return computeQuantityValue({
    billingUnit: unit,
    durationMinutes: it.durationMinutes != null ? Number(it.durationMinutes) : undefined,
    quantity: Number(it.quantity),
    widthMm: it.widthMm != null ? Number(it.widthMm) : null,
    heightMm: it.heightMm != null ? Number(it.heightMm) : null,
    lengthMeters: it.lengthMeters != null ? Number(it.lengthMeters) : undefined,
  });
}

/** Ölçüsü bozuk ya da eksik kalemde (en/boy 0) hata yerine null. */
export function pricedMeasureOrNull(it: Parameters<typeof pricedMeasure>[0]): number | null {
  try {
    return pricedMeasure(it);
  } catch {
    return null;
  }
}
