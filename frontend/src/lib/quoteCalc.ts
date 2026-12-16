import type { MeasurementType, Plate, QuoteItemInput } from '../types';

/** Sunucunun `round(x, 4)`'ü: ölçü (m², metre, saat, adet) 4 haneye yuvarlanır, tutar o ölçüden hesaplanır. */
function round4(n: number): number {
  return Math.round((n + Number.EPSILON) * 10000) / 10000;
}

/**
 * Backend `computeQuantityValue` ile aynı: m² = en×boy×adet, metre =
 * uzunluk×adet, saat = süre(dk)/60 (adetle çarpılmaz), diğer = adet — hepsi
 * 4 haneye yuvarlanmış. (Yuvarlanmadan çarpılınca ekrandaki tutar kayda geçenden
 * birkaç kuruş farklı çıkıyordu: 5 dk × 933/saat ekranda 77,75, kayıtta 77,72.)
 */
function quantityValue(
  unit: MeasurementType,
  quantity: number,
  widthMm?: number | null,
  heightMm?: number | null,
  lengthMeters?: number | null,
  minutes?: number | null,
): number | null {
  if (unit === 'time') {
    if (minutes == null) return null;
    return round4(minutes / 60);
  }
  if (unit === 'area') {
    if (!widthMm || !heightMm) return null;
    return round4((Number(widthMm) / 1000) * (Number(heightMm) / 1000) * quantity);
  }
  if (unit === 'length') {
    if (!lengthMeters) return null;
    return round4(Number(lengthMeters) * quantity);
  }
  return round4(quantity);
}

export interface LinePreview {
  unit: MeasurementType;
  measure: number | null; // m² / metre / adet / saat
  lineTotal: number;
  /** Süreyle kalemde faturalanacak dakika (asgari süre uygulanmış). */
  billedMinutes?: number | null;
  /** Asgari (m² / metre / adet) uygulandıysa faturalanan ölçü; yoksa boş. */
  billedMeasure?: number | null;
}

/** Asgari fiyatlandırma (ayarlar → fiyatlandırma); boş/0 = asgari yok. */
export interface Minimums {
  minMinutes?: number | null;
  minArea?: number | null;
  minMeters?: number | null;
  minPieces?: number | null;
}

/** Sunucudaki minimumMeasure ile aynı: ölçü asgarinin altındaysa asgari (süre ve ağırlık hariç). */
export function minimumMeasure(unit: MeasurementType, measure: number, mins: Minimums): number | null {
  const min =
    unit === 'area' ? Number(mins.minArea) || 0 : unit === 'length' ? Number(mins.minMeters) || 0 : unit === 'piece' ? Number(mins.minPieces) || 0 : 0;
  return min > 0 && measure < min ? round4(min) : null;
}

/** Kalemin asgari tercihi: kalemde açıkça seçildiyse o, değilse teklif geneli. */
export function minimumSkipped(itemMode: 'apply' | 'skip' | null | undefined, quoteOff: boolean | undefined): boolean {
  if (itemMode === 'skip') return true;
  if (itemMode === 'apply') return false;
  return !!quoteOff;
}

/** Süreyle işte faturalanan süre: girilen süre ile asgari sürenin büyüğü. */
export function billedMinutes(
  minutes: number | null | undefined,
  minMinutes: number | null | undefined,
): number | null {
  if (minutes == null || Number.isNaN(Number(minutes))) return null;
  return Math.max(Number(minutes), Number(minMinutes) || 0);
}

/**
 * Bir teklif kaleminin tahmini ölçüsünü ve satır tutarını hesaplar (teklif henüz
 * oluşturulmadan canlı önizleme için) — backend `computeLineTotal` ile aynı kural:
 * birim fiyat ölçü birimine (m²/metre/adet) uygulanır. m² seçili ama ebat yoksa
 * adet bazına düşülür.
 */
export function quoteLinePreview(
  item: QuoteItemInput,
  plate: Plate | undefined,
  minimums: Minimums | number = {},
): LinePreview {
  const mins: Minimums = typeof minimums === 'number' ? { minMinutes: minimums } : minimums;
  const minMinutes = Number(mins.minMinutes) || 0;
  const unit: MeasurementType =
    item.billingUnit ?? plate?.measurementType ?? 'piece';
  const price = Number(item.unitPrice) || 0;
  // Hizmet kalemi: miktar doğrudan hizmetin birimindedir (metre, adet, m², saat).
  if (item.lineKind === 'service') {
    const q = Number(item.quantity) || 0;
    return { unit, measure: q, lineTotal: Math.round(q * price * 100) / 100 };
  }
  // Süre: birim fiyat saatlik; sunucu da aynı asgari süreyi uygular.
  if (unit === 'time') {
    const billed = billedMinutes(item.durationMinutes, minMinutes);
    const measure = quantityValue('time', 0, null, null, null, billed);
    return {
      unit,
      measure,
      billedMinutes: billed,
      lineTotal: measure == null ? 0 : round2(measure * price),
    };
  }
  const widthMm = item.widthMm ?? plate?.widthMm ?? null;
  const heightMm = item.heightMm ?? plate?.heightMm ?? null;
  const qty = Number(item.quantity) || 0;

  // m² seçili ama ebat yoksa → adet bazına düş (güvenli geri dönüş).
  if (unit === 'area' && (!widthMm || !heightMm)) {
    return { unit, measure: qty, lineTotal: round2(qty * price) };
  }
  // Metre (şerit/rulo) SATIŞINDA metre quantity'de taşınır: lengthMeters yoksa
  // quantity'yi metre kabul et (backend computeLineTotal ile aynı kural).
  const priced = (measure: number): LinePreview => {
    const billed = minimumMeasure(unit, measure, mins);
    return { unit, measure, billedMeasure: billed, lineTotal: round2((billed ?? measure) * price) };
  };
  if (unit === 'length' && !item.lengthMeters) {
    return priced(round4(qty));
  }
  const measure = quantityValue(unit, qty, widthMm, heightMm, item.lengthMeters);
  if (measure == null) return { unit, measure, lineTotal: 0 };
  return priced(measure);
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export const UNIT_LABEL: Record<MeasurementType, string> = {
  area: 'm²',
  length: 'm',
  piece: 'adet',
  weight: 'kg',
  time: 'saat',
};

/**
 * Tabakadan "yalnız kesilen parça" düşülürse geriye kalan (sunucudaki reduceSheet ile aynı
 * giyotin kuralı): tam boy kesimde en, tam en kesimde boy; ikisi de kısmiyse daha büyük kalanı
 * bırakan eksen düşülür. null → tabaka tükenir.
 */
export function sheetRemainder(
  sheetW: number,
  sheetH: number,
  cutW: number | null | undefined,
  cutH: number | null | undefined,
  qty: number,
): { widthMm: number; heightMm: number } | null {
  const W = Number(sheetW) || 0;
  const H = Number(sheetH) || 0;
  const q = Math.max(1, Number(qty) || 1);
  const cw = Math.min(Number(cutW) > 0 ? Number(cutW) : W, W);
  const ch = Number(cutH) > 0 ? Number(cutH) : H;
  const tol = 1;
  const fullW = cw >= W - tol;
  const fullH = ch >= H - tol;
  let reduceWidth: boolean;
  if (fullH && !fullW) reduceWidth = true;
  else if (fullW && !fullH) reduceWidth = false;
  else if (fullW && fullH) reduceWidth = false;
  else reduceWidth = (W - cw * q) * H > W * (H - ch * q);
  const next = (reduceWidth ? W : H) - (reduceWidth ? cw : ch) * q;
  if (next <= tol) return null;
  return reduceWidth ? { widthMm: next, heightMm: H } : { widthMm: W, heightMm: next };
}
