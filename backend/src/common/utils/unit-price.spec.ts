import { MeasurementType } from '../enums/measurement-type.enum';
import { QuoteLineKind } from '../enums/quote-status.enum';
import { matchQuoteRecords } from '../../modules/quotes/quote-machine.util';
import { QuoteItem } from '../../modules/quotes/entities/quote-item.entity';
import { repriceJob } from '../../modules/quotes/services/quote-reprice.service';
import { SaleItem } from '../../modules/sales/entities/sale-item.entity';
import { ShopTransferItem } from '../../modules/shop-transfers/entities/shop-transfer-item.entity';
import { exactUnitPrice } from './unit-price';

const load = <T extends object>(e: T, x: object): T => {
  Object.assign(e, x);
  (e as unknown as { restoreUnitPrice(): void }).restoreUnitPrice();
  return e;
};

describe('kuruşun altındaki birim fiyat', () => {
  it('tutardan geri bulunur; tutarı veren en kısa fiyat seçilir', () => {
    expect(exactUnitPrice('1000.00', '0.13', '125.00')).toBe(0.125);
    const p = exactUnitPrice(12, 83.33, 1000);
    expect(p).toBe(83.333);
    expect(Math.round(p * 12 * 100) / 100).toBe(1000);
  });

  it('fark yuvarlamadan gelmiyorsa saklanan fiyat geçerlidir', () => {
    expect(exactUnitPrice(2, '100.00', '150.00')).toBe(100); // asgari ölçü, pazarlık
    expect(exactUnitPrice(0.33, 10.01, 3.3)).toBe(10.01);
    expect(exactUnitPrice(null, '5.00', '5.00')).toBe(5);
  });

  it('teklif kalemi okunurken gerçek fiyatı taşır: satışa onaylanan tutarla döner', () => {
    const it = load(new QuoteItem(), { lineKind: QuoteLineKind.SALE, billingUnit: MeasurementType.PIECE, quantity: '1000.00', unitPrice: '0.13', lineTotal: '125.00' });
    expect(it.unitPrice).toBe(0.125);
    const area = load(new QuoteItem(), { lineKind: QuoteLineKind.SALE, billingUnit: MeasurementType.AREA, quantity: '100', widthMm: '2000', heightMm: '1000', unitPrice: '1.01', lineTotal: '201.00' });
    expect(area.unitPrice).toBe(1.005);
    // Fiyat zaten doğruysa ve ölçü bozuksa dokunulmaz.
    expect(load(new QuoteItem(), { lineKind: QuoteLineKind.SALE, billingUnit: MeasurementType.PIECE, quantity: '2', unitPrice: '50.00', lineTotal: '100.00' }).unitPrice).toBe('50.00');
    expect(load(new QuoteItem(), { lineKind: QuoteLineKind.SALE, billingUnit: MeasurementType.AREA, quantity: '1', widthMm: '0', heightMm: '0', unitPrice: '50.00', lineTotal: '0' }).unitPrice).toBe('50.00');
  });

  it('satış kalemi de aynı; ölçüsü tabakanın biriminden', () => {
    expect(load(new SaleItem(), { quantity: '1000', unitPrice: '0.13', lineTotal: '125.00', billingUnit: MeasurementType.PIECE }).unitPrice).toBe(0.125);
    expect(load(new SaleItem(), { quantity: '100', widthMm: '2000', heightMm: '1000', unitPrice: '1.01', lineTotal: '201.00', plate: { measurementType: MeasurementType.AREA } }).unitPrice).toBe(1.005);
  });

  it('onay bekleyen işletmeler arası kalem onaylanırken aynı tutarı verir', () => {
    expect(load(new ShopTransferItem(), { measurementType: MeasurementType.LENGTH, quantity: '1000', unitPrice: '0.13', lineTotal: '125.00' }).unitPrice).toBe(0.125);
    expect(load(new ShopTransferItem(), { measurementType: MeasurementType.AREA, quantity: '100', widthMm: '2000', heightMm: '1000', unitPrice: '1.01', lineTotal: '201.00' }).unitPrice).toBe(1.005);
  });

  it('teklif kalemi, kuruşa yuvarlı saklanan iş ve satışla eşleşir', () => {
    const line = { quantity: 1000, unitPrice: 0.125, lineTotal: 125 };
    const items = [{ id: 'a', lineKind: QuoteLineKind.PROCESSING, ...line }, { id: 'b', lineKind: QuoteLineKind.SALE, ...line }];
    const m = matchQuoteRecords(items, [{ id: 'j', quantity: 1000, ratePerUnit: '0.13', quantityValue: 1000 }], [{ id: 's', quantity: 1000, unitPrice: '0.13', lineTotal: 125 }], false);
    expect([m.jobs.get('j'), m.saleItems.get('s')]).toEqual(['a', 'b']);
  });

  it('başka kalemin fiyatı düzeltilirken bu işin tutarı değişmez', () => {
    const job = { quantityValue: '1000', ratePerUnit: '0.13', extraCost: 0, discountAmount: 0, laborCost: '125.00', totalCost: '125.00' };
    expect(repriceJob(job as never, 0.13, 0)).toEqual({ labor: 125, disc: 0, total: 125 });
    expect(repriceJob(job as never, 0.125, 0)).toEqual({ labor: 125, disc: 0, total: 125 });
    expect(repriceJob(job as never, 0.135, 0).total).toBe(135);
  });
});
