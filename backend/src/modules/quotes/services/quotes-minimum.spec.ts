import { QuotesService } from './quotes.service';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';
import { QuoteLineKind } from '../../../common/enums/quote-status.enum';

/** Teklif kaleminde asgari fiyatlandırma (m² / metre / adet) ve satır tutarı. */
describe('QuotesService asgari fiyatlandırma', () => {
  const calc = (
    item: Record<string, unknown>,
    plate: Record<string, unknown> | null,
    mins: Record<string, number> = {},
  ) =>
    (QuotesService.prototype as unknown as {
      computeLineTotal: (i: unknown, p: unknown, m: unknown) => { lineTotal: number; billedMeasure: number | null };
    }).computeLineTotal.call({}, { lineKind: QuoteLineKind.SALE, ...item }, plate, mins);

  const mins = { minArea: 1, minMeters: 2, minPieces: 5 };

  it('m²: küçük parçada asgari m² faturalanır', () => {
    const r = calc({ quantity: 1, unitPrice: 100, widthMm: 400, heightMm: 600 }, { measurementType: MeasurementType.AREA }, mins);
    expect(r).toEqual({ lineTotal: 100, billedMeasure: 1 });
  });

  it('asgari kapalıyken (boş asgari) gerçek ölçü faturalanır', () => {
    const r = calc({ quantity: 1, unitPrice: 100, widthMm: 400, heightMm: 600 }, { measurementType: MeasurementType.AREA }, {});
    expect(r).toEqual({ lineTotal: 24, billedMeasure: null });
  });

  it('kalemde seçilen tür plakanın türünü ezer: tabaka adetle fiyatlanır', () => {
    const r = calc(
      { quantity: 2, unitPrice: 300, billingUnit: MeasurementType.PIECE },
      { measurementType: MeasurementType.AREA, widthMm: 1220, heightMm: 2440 },
      mins,
    );
    expect(r).toEqual({ lineTotal: 1500, billedMeasure: 5 });
  });

  it('metre: uzunluk verilmezse miktar metredir ve asgari uygulanır', () => {
    const r = calc({ quantity: 1.5, unitPrice: 40, billingUnit: MeasurementType.LENGTH }, null, mins);
    expect(r).toEqual({ lineTotal: 80, billedMeasure: 2 });
  });

  it('asgarinin üstünde ölçüde değişiklik yok', () => {
    const r = calc({ quantity: 8, unitPrice: 10, billingUnit: MeasurementType.PIECE }, null, mins);
    expect(r).toEqual({ lineTotal: 80, billedMeasure: null });
  });
});
