import { QuoteLineKind } from '../../common/enums/quote-status.enum';
import { matchQuoteRecords } from './quote-machine.util';

describe('teklif kalemi ↔ iş / satış eşleşmesi', () => {
  const { SALE, PROCESSING, SERVICE } = QuoteLineKind;

  it('aynı plakanın iki kalemi fiyat ve miktarla ayrılır', () => {
    const r = matchQuoteRecords(
      [
        { id: 'a', lineKind: PROCESSING, plateId: 'p', quantity: '1', unitPrice: '100.00' },
        { id: 'b', lineKind: PROCESSING, plateId: 'p', quantity: '1', unitPrice: '250.00' },
        { id: 's', lineKind: SALE, plateId: 'p', quantity: 1, unitPrice: 900 },
      ],
      [
        { id: 'j2', plateId: 'p', quantity: '1', ratePerUnit: '250.0000' },
        { id: 'j1', plateId: 'p', quantity: '1', ratePerUnit: '100.0000' },
      ],
      [{ id: 'si', plateId: 'p', quantity: '1.00', unitPrice: '900.00' }],
    );
    expect([...r.jobs]).toEqual([
      ['j1', 'a'],
      ['j2', 'b'],
    ]);
    expect([...r.saleItems]).toEqual([['si', 's']]);
  });

  it('kuyrukta fiyatı değişen iş yine malzemesi/hizmetiyle bulunur; ilgisiz iş eşlenmez', () => {
    const r = matchQuoteRecords(
      [
        { id: 'a', lineKind: SERVICE, serviceTypeId: 'bukum', quantity: 5, unitPrice: 40 },
        { id: 'b', lineKind: PROCESSING, plateId: 'p', quantity: 1, unitPrice: 10 },
      ],
      [
        { id: 'j1', serviceTypeId: 'bukum', quantity: 5, ratePerUnit: 45 },
        { id: 'j2', plateId: 'baska', quantity: 1, ratePerUnit: 10 },
      ],
      [],
    );
    expect([...r.jobs]).toEqual([['j1', 'a']]);
  });
});
