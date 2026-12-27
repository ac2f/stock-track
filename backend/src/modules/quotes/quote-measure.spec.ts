import { jobQuantityUnit, quoteLineMeasure } from './quote-measure';

describe('Müşteriye yazılan teklif ölçüsü', () => {
  const cases: [string, Parameters<typeof quoteLineMeasure>[0], number, number, string][] = [
    ['metre', { lineKind: 'sale', quantity: '12.00', billingUnit: 'length' }, 50, 600, 'length'],
    ['m²', { lineKind: 'sale', quantity: 2, billingUnit: 'area', widthMm: '1500', heightMm: '1200' }, 100, 360, 'area'],
    ['süre saatle', { lineKind: 'processing', quantity: 1, billingUnit: 'time', durationMinutes: '90' }, 600, 900, 'time'],
    ['asgari', { lineKind: 'processing', quantity: 1, billingUnit: 'area', widthMm: 100, heightMm: 100, billedMeasure: '0.5' }, 200, 100, 'area'],
    ['hizmet', { lineKind: 'service', quantity: 3, billingUnit: 'area', billedMeasure: null }, 40, 120, 'area'],
    ['ölçüsüz m² adete düşer', { lineKind: 'sale', quantity: 4, billingUnit: 'area' }, 10, 40, 'piece'],
  ];
  it.each(cases)('%s: ölçü × birim fiyat = tutar', (_n, line, price, total, unit) => {
    const m = quoteLineMeasure(line);
    expect(m.unit).toBe(unit);
    expect(m.value * price).toBeCloseTo(total, 2);
  });
});

it('iş miktarının birimi', () => {
  const job = (qty_basis: string, quantity: number, qty_value: number, plate = true, qty_length: string | null = null) =>
    jobQuantityUnit({ qty_basis, quantity, qty_value, qty_plate: plate ? 'p1' : null, qty_length });
  expect(job('length', 12, 12)).toBe('m');
  expect(job('length', 4, 10, true, '2.5')).toBe('adet');
  expect(job('area', 1, 1)).toBe('adet');
  // Hizmet işi: miktar hizmetin birimindedir.
  expect(job('area', 3, 3, false)).toBe('m²');
  expect(job('time', 2, 2, false)).toBe('saat');
  expect(job('area', 2, 0.5, false)).toBe('adet');
});
