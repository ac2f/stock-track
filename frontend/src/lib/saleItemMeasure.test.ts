import { describe, expect, it } from 'vitest';
import { saleItemMeasureText } from './saleItemMeasure';

const plate = { measurementType: 'area' };

describe('satış kaleminin ölçüsü', () => {
  it('taneyle satılan levha m² yazılmaz: birim fiyatla çarpılınca tutarı verir', () => {
    expect(saleItemMeasureText({ quantity: 1, widthMm: 2000, heightMm: 1000, unitPrice: 900, lineTotal: 900, billingUnit: 'piece', plate })).toBe('1 adet');
  });
  it('m² satışında parça adedi ve küçük alan görünür', () => {
    expect(saleItemMeasureText({ quantity: '3.00', widthMm: 150, heightMm: 150, unitPrice: 412.55, lineTotal: 27.85, billingUnit: 'area', plate })).toBe('3 adet · 0,0675 m²');
  });
  it('asgari, metre, kilo ve birimi olmayan eski kalem', () => {
    expect(saleItemMeasureText({ quantity: 1, widthMm: 100, heightMm: 100, unitPrice: 100, lineTotal: 50, billingUnit: 'area' })).toBe('1 adet · 0,5 m² (asgari)');
    expect(saleItemMeasureText({ quantity: 12, unitPrice: 10, lineTotal: 120, billingUnit: 'length' })).toBe('12 m');
    expect(saleItemMeasureText({ quantity: 2, billingUnit: 'weight' })).toBe('2 kg');
    expect(saleItemMeasureText({ quantity: 5 })).toBe('5 adet');
  });
});
