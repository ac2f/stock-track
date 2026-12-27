import { saleItemLine } from './statement-details';
import { lineText } from './statement-view';

/** Ekstre satırında ölçü × birim fiyat tutarı vermeli. */
describe('saleItemLine: faturalanan ölçü', () => {
  const text = (it: object) => lineText(saleItemLine({ itemName: 'Pleksi', ...it } as never, 'TRY', false));

  it('küçük parçanın alanı yuvarlanmaz', () => {
    expect(text({ billingUnit: 'area', quantity: 1, widthMm: 1500, heightMm: 11, unitPrice: 10, lineTotal: 0.17 })).toContain('0,0165 m² × 10,00');
  });

  it('yuvarlanmış birim fiyat adedi değiştirmez (300 adet, 300,3 değil)', () => {
    expect(text({ quantity: 300, unitPrice: 3.33, lineTotal: 1000 })).toContain('300 adet × 3,33');
  });

  it('asgari ölçüyle faturalanan kalemde asgari görünür; ebadı olmayan alan kalemi miktarıyla yazılır', () => {
    expect(text({ billingUnit: 'area', quantity: 1, widthMm: 150, heightMm: 150, unitPrice: 412.5, lineTotal: 103.13 })).toContain('0,25 m²');
    expect(text({ billingUnit: 'area', quantity: 2, unitPrice: 50, lineTotal: 100 })).toContain('2 m² × 50,00');
  });
});
