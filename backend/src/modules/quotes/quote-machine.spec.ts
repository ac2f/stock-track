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

  it('aynı tabakadan aynı m² fiyatına iki parça ebadıyla ayrılır (iş ve satış)', () => {
    const line = (id: string, lineKind: QuoteLineKind, mm: number, lineTotal: number) => ({
      id, lineKind, plateId: 'p', quantity: '1', unitPrice: '100', widthMm: `${mm}.00`, heightMm: `${mm}.00`, lineTotal,
    });
    const r = matchQuoteRecords(
      [line('a', PROCESSING, 500, 25), line('b', PROCESSING, 1000, 100), line('s1', SALE, 500, 25), line('s2', SALE, 1000, 100)],
      [
        { id: 'jb', plateId: 'p', quantity: 1, ratePerUnit: 100, quantityValue: 1, widthMm: 1000, heightMm: 1000 },
        { id: 'ja', plateId: 'p', quantity: 1, ratePerUnit: 100, quantityValue: 0.25, widthMm: 500, heightMm: 500 },
      ],
      [
        { id: 'sb', plateId: 'p', quantity: 1, unitPrice: 100, lineTotal: 100, widthMm: 1000, heightMm: 1000 },
        { id: 'sa', plateId: 'p', quantity: 1, unitPrice: 100, lineTotal: 25, widthMm: 500, heightMm: 500 },
      ],
    );
    expect(Object.fromEntries(r.jobs)).toEqual({ ja: 'a', jb: 'b' });
    expect(Object.fromEntries(r.saleItems)).toEqual({ sa: 's1', sb: 's2' });
  });

  it('aynı saat ücretli iki iş süresiyle ayrılır; `loose` kapalıyken fiyatı değişen iş eşlenmez', () => {
    const items = [
      { id: 'a', lineKind: PROCESSING, plateId: 'p', quantity: 1, unitPrice: 600, lineTotal: 100 },
      { id: 'b', lineKind: PROCESSING, plateId: 'p', quantity: 1, unitPrice: 600, lineTotal: 300 },
    ];
    const jobs = [
      { id: 'jb', plateId: 'p', quantity: 1, ratePerUnit: 600, quantityValue: 0.5 },
      { id: 'ja', plateId: 'p', quantity: 1, ratePerUnit: 600, quantityValue: 0.1667 },
    ];
    expect(Object.fromEntries(matchQuoteRecords(items, jobs, []).jobs)).toEqual({ ja: 'a', jb: 'b' });
    expect(matchQuoteRecords(items, [{ ...jobs[0], ratePerUnit: 500 }], [], false).jobs.size).toBe(0);
  });
});

describe('malzemesiz işleme satırı', () => {
  it('kendi işiyle eşlenir; hizmet işini ya da malzemeli işi almaz', () => {
    const line = { id: 'i1', lineKind: QuoteLineKind.PROCESSING, plateId: null, quantity: 1, unitPrice: 750, lineTotal: 750 };
    const job = (id: string, over: object) => ({ id, plateId: null, serviceTypeId: null, quantity: 1, quantityValue: 1, ratePerUnit: 750, ...over });
    const jobs = [job('hizmet', { serviceTypeId: 'h' }), job('malzemeli', { plateId: 'p' }), job('serbest', {})];
    expect([...matchQuoteRecords([line] as never, jobs as never, [], false).jobs]).toEqual([['serbest', 'i1']]);
  });
});
