import { BadRequestException } from '@nestjs/common';
import { MeasurementType } from '../../common/enums/measurement-type.enum';
import { billedMinutes, computeQuantityValue, minimumMeasure, minimumSkipped } from './processing-calc.util';

describe('processing-calc.util — computeQuantityValue', () => {
  it('AREA: m² = en(mm)×boy(mm)×adet (m² cinsinden)', () => {
    // 2000mm × 1000mm = 2 m², 3 adet → 6 m²
    expect(
      computeQuantityValue({
        billingUnit: MeasurementType.AREA,
        quantity: 3,
        widthMm: 2000,
        heightMm: 1000,
      }),
    ).toBe(6);
  });

  it('LENGTH: metre = uzunluk × adet (kutu harf)', () => {
    // 12.5 m × 2 = 25 m
    expect(
      computeQuantityValue({
        billingUnit: MeasurementType.LENGTH,
        quantity: 2,
        lengthMeters: 12.5,
      }),
    ).toBe(25);
  });

  it('PIECE: doğrudan adet', () => {
    expect(
      computeQuantityValue({ billingUnit: MeasurementType.PIECE, quantity: 7 }),
    ).toBe(7);
  });

  it('WEIGHT: doğrudan miktar', () => {
    expect(
      computeQuantityValue({
        billingUnit: MeasurementType.WEIGHT,
        quantity: 12.5,
      }),
    ).toBe(12.5);
  });

  it('AREA: en/boy yoksa hata verir', () => {
    expect(() =>
      computeQuantityValue({
        billingUnit: MeasurementType.AREA,
        quantity: 1,
        widthMm: 1000,
      }),
    ).toThrow(BadRequestException);
  });

  it('LENGTH: lengthMeters yoksa quantity metre kabul edilir (hata vermez)', () => {
    expect(
      computeQuantityValue({
        billingUnit: MeasurementType.LENGTH,
        quantity: 3,
      }),
    ).toBe(3);
  });

  it('LENGTH: lengthMeters verilirse uzunluk × adet', () => {
    expect(
      computeQuantityValue({
        billingUnit: MeasurementType.LENGTH,
        quantity: 2,
        lengthMeters: 1.5,
      }),
    ).toBe(3);
  });
});

describe('süreyle faturalama', () => {
  it('saat = süre / 60; adet süreyi çarpmaz', () => {
    expect(
      computeQuantityValue({
        billingUnit: MeasurementType.TIME,
        quantity: 3,
        durationMinutes: 45,
      }),
    ).toBe(0.75);
  });

  it('asgari süre: kısa iş asgariden faturalanır', () => {
    expect(billedMinutes(12, 30)).toBe(30);
    expect(billedMinutes(45, 30)).toBe(45);
    expect(billedMinutes(45, 0)).toBe(45);
    expect(billedMinutes(null, 30)).toBeNull();
  });
});

describe('asgari süre', () => {
  it('girilen süre ile asgari sürenin büyüğü, 2 haneye yuvarlanmış; süre yoksa null', () => {
    expect(billedMinutes(5, 15)).toBe(15);
    expect(billedMinutes(20.125, 15)).toBe(20.13);
    expect(billedMinutes(7, null)).toBe(7);
    expect(billedMinutes(null, 15)).toBeNull();
  });
});

describe('asgari ölçü (m² / metre / adet)', () => {
  const mins = { minArea: 1, minMeters: 2, minPieces: 5 };
  it('asgarinin altındaki ölçüde asgari faturalanır', () => {
    expect(minimumMeasure(MeasurementType.AREA, 0.24, mins)).toEqual({ billed: 1, minimum: 1 });
    expect(minimumMeasure(MeasurementType.LENGTH, 1.5, mins)).toEqual({ billed: 2, minimum: 2 });
    expect(minimumMeasure(MeasurementType.PIECE, 3, mins)).toEqual({ billed: 5, minimum: 5 });
  });
  it('asgariye eşit/üstünde, asgari yoksa ya da ağırlıkta uygulanmaz', () => {
    expect(minimumMeasure(MeasurementType.AREA, 1, mins).billed).toBeNull();
    expect(minimumMeasure(MeasurementType.PIECE, 9, mins).billed).toBeNull();
    expect(minimumMeasure(MeasurementType.AREA, 0.2, {}).billed).toBeNull();
    expect(minimumMeasure(MeasurementType.WEIGHT, 0.2, mins).billed).toBeNull();
  });
  it('kalem tercihi teklif genelini ezer', () => {
    expect(minimumSkipped(undefined, false)).toBe(false);
    expect(minimumSkipped(undefined, true)).toBe(true);
    expect(minimumSkipped('apply', true)).toBe(false);
    expect(minimumSkipped('skip', false)).toBe(true);
  });
});
