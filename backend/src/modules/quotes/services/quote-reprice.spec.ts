import { MeasurementType } from '../../../common/enums/measurement-type.enum';
import { QuoteLineKind } from '../../../common/enums/quote-status.enum';
import { priceEditView } from '../../settings/settings.service';
import { pricedMeasure } from '../quote-measure';
import { shareDiscount } from '../../service-catalog/service-catalog.util';
import { repriceJob, saleEntries } from './quote-reprice.service';

describe('Onaylı teklif fiyat düzeltme', () => {
  const base = { quantity: 1, widthMm: null, heightMm: null, lengthMeters: null, durationMinutes: null, billedMeasure: null };

  it('fiyatlanan ölçü: m², asgari, süre, hizmet', () => {
    expect(pricedMeasure({ ...base, lineKind: QuoteLineKind.SALE, billingUnit: MeasurementType.AREA, widthMm: 500, heightMm: 1000 } as never)).toBeCloseTo(0.5);
    expect(pricedMeasure({ ...base, lineKind: QuoteLineKind.SALE, billingUnit: MeasurementType.AREA, widthMm: 100, heightMm: 100, billedMeasure: 1 } as never)).toBe(1);
    expect(pricedMeasure({ ...base, lineKind: QuoteLineKind.PROCESSING, billingUnit: MeasurementType.TIME, durationMinutes: 30 } as never)).toBeCloseTo(0.5);
    expect(pricedMeasure({ ...base, lineKind: QuoteLineKind.SERVICE, quantity: 3, billingUnit: MeasurementType.PIECE } as never)).toBe(3);
  });

  it('indirim payları orantılı ve toplamı korunur', () => {
    const m = shareDiscount([{ id: 'a', amount: 100 }, { id: 'b', amount: 200 }], 31);
    expect(m.get('a')).toBe(10.33);
    expect((m.get('a') ?? 0) + (m.get('b') ?? 0)).toBeCloseTo(31);
  });

  it('işte pazarlıkla belirlenen tutar, başka kalemin fiyatı düzeltilince değişmez', () => {
    // 3 × 900 = 2700 iken 400'e anlaşılmış.
    const agreed = { quantityValue: 3, ratePerUnit: 900, extraCost: 0, discountAmount: 0, laborCost: 400, totalCost: 400 };
    expect(repriceJob(agreed, 900, 0)).toEqual({ labor: 400, disc: 0, total: 400 });
    // Kalemin kendi fiyatı düzeltilirse yeni fiyat geçerlidir.
    expect(repriceJob(agreed, 100, 0)).toEqual({ labor: 300, disc: 0, total: 300 });
  });

  it('fiyatı değişmeyen hizmette paket indiriminin yeni payı işlenir', () => {
    const job = { quantityValue: 2, ratePerUnit: 100, extraCost: 10, discountAmount: 20, laborCost: 200, totalCost: 190 };
    expect(repriceJob(job, 100, 30)).toEqual({ labor: 200, disc: 30, total: 180 });
    expect(repriceJob(job, 100, 500)).toEqual({ labor: 200, disc: 210, total: 0 });
  });

  it('pencere süresi dolunca kapalı görünür', () => {
    const now = Date.now();
    expect(priceEditView(new Date(now + 60_000), 'X', now).open).toBe(true);
    const closed = priceEditView(new Date(now - 1), 'X', now);
    expect(closed.open).toBe(false);
    expect(closed.until).toBeNull();
  });
  it('müşteri kendi malını aldıysa borç ve pay kayıtları karışmaz', () => {
    const debit = { customerId: 'a', entryType: 'debit', amount: 200 };
    const credit = { customerId: 'a', entryType: 'credit', amount: 180 };
    for (const list of [[debit, credit], [credit, debit]]) {
      expect(saleEntries(list as never, { buyerCustomerId: 'a', ownerCustomerId: 'a' })).toEqual({ buyerEntry: debit, ownerEntry: credit });
    }
    expect(saleEntries([debit] as never, { buyerCustomerId: 'a', ownerCustomerId: null }).ownerEntry).toBeUndefined();
  });
});
