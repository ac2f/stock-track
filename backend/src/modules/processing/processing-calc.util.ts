import { BadRequestException } from '@nestjs/common';
import { MeasurementType } from '../../common/enums/measurement-type.enum';
import { round, totalAreaM2 } from '../../common/utils/area.util';

export interface QuantityInput {
  billingUnit: MeasurementType;
  quantity: number;
  widthMm?: number | null;
  heightMm?: number | null;
  lengthMeters?: number | null;
  /** TIME: işin toplam süresi (dakika). */
  durationMinutes?: number | null;
}

/**
 * Faturalanan ölçü miktarını birime göre hesaplar (saf fonksiyon).
 *  - AREA   → m² = en × boy × adet
 *  - LENGTH → metre = uzunluk × adet   [kutu harf makineleri]
 *  - TIME   → saat = süre (dk) / 60 — süre işin TOPLAMIDIR, adetle çarpılmaz
 *             (adet işlenen plaka sayısıdır, stok için). Süre yoksa adet dakika.
 *  - PIECE / WEIGHT → doğrudan adet/miktar
 *
 * Hem ProcessingService (gerçek kayıt) hem QuotesService (teklif tahmini) kullanır.
 */
export function computeQuantityValue(input: QuantityInput): number {
  const { billingUnit, quantity } = input;
  switch (billingUnit) {
    case MeasurementType.AREA: {
      if (input.widthMm == null || input.heightMm == null) {
        throw new BadRequestException(
          'm² hesabı için en ve boy (kalemde veya plakadan) tanımlı olmalıdır.',
        );
      }
      return totalAreaM2(Number(input.widthMm), Number(input.heightMm), quantity);
    }
    case MeasurementType.LENGTH: {
      // Metre bazlı işlemede lengthMeters verilmemişse quantity'yi metre kabul et
      // (satış tarafındaki fallback ile tutarlı) — "lengthMeters zorunludur"
      // hatası vermeden şerit/rulo işi kuyruğa eklenebilsin.
      if (input.lengthMeters == null) {
        return round(quantity, 4);
      }
      return round(input.lengthMeters * quantity, 4);
    }
    case MeasurementType.TIME: {
      const minutes =
        input.durationMinutes != null ? Number(input.durationMinutes) : quantity;
      return round(minutes / 60, 4);
    }
    default:
      // PIECE / WEIGHT → doğrudan adet/miktar.
      return round(quantity, 4);
  }
}

/**
 * Süreyle faturalanan işte asgari süre: "iş en az X dakikadan başlar".
 * Girilen süre bundan kısaysa asgari süre faturalanır. Kayda FATURALANAN süre
 * yazılır; böylece teklif, işleme ve belgeler aynı süreyi gösterir.
 */
export function billedMinutes(
  minutes: number | null | undefined,
  minMinutes: number | null | undefined,
): number | null {
  if (minutes == null) return null;
  const min = Number(minMinutes) || 0;
  return round(Math.max(Number(minutes), min), 2);
}

/** Birime göre asgari ölçüler (ayarlar → kesim fiyatlandırması). */
export interface MeasureMinimums {
  minArea?: number | null;
  minMeters?: number | null;
  minPieces?: number | null;
}

/**
 * m² / metre / adetle fiyatlanan kalemde asgari ölçü: ölçü asgarinin altındaysa asgari
 * faturalanır. Süre (TIME) burada değil billedMinutes ile; ağırlıkta asgari yok.
 * `billed` null → asgari uygulanmadı (ölçü zaten asgariye eşit/üstünde ya da asgari yok).
 */
export function minimumMeasure(
  unit: MeasurementType,
  measure: number,
  mins: MeasureMinimums,
): { billed: number | null; minimum: number } {
  const minimum =
    unit === MeasurementType.AREA
      ? Number(mins.minArea) || 0
      : unit === MeasurementType.LENGTH
        ? Number(mins.minMeters) || 0
        : unit === MeasurementType.PIECE
          ? Number(mins.minPieces) || 0
          : 0;
  if (minimum <= 0 || !(measure < minimum)) return { billed: null, minimum };
  return { billed: round(minimum, 4), minimum };
}

/** Kalemin asgari tercihi: kalemde açıkça seçildiyse o, değilse teklif geneli. */
export function minimumSkipped(
  itemMode: 'apply' | 'skip' | null | undefined,
  quoteOff: boolean | null | undefined,
): boolean {
  if (itemMode === 'skip') return true;
  if (itemMode === 'apply') return false;
  return !!quoteOff;
}

/**
 * İş tamamlanınca stoktan düşecek miktar (tabaka dışı malzeme). Boyu ayrı yazılan rulo işinde adet × boy; uzunluk
 * bilinmiyorsa (süreyle iş ya da miktar zaten metre) iş miktarı. Sabah özeti de aynı kuralı kullanır.
 */
export function stockUseOf(measurementType: string | null | undefined, quantity: number, lengthM?: number | string | null): number {
  const metres = Number(lengthM) || 0;
  if (measurementType !== MeasurementType.LENGTH || metres <= 0) return quantity;
  return Math.round(metres * quantity * 100) / 100;
}
