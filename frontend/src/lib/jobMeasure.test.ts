import { describe, expect, it } from 'vitest';
import { jobMeasureText } from './jobMeasure';

describe('işin ölçüsü', () => {
  const min = { plateId: 'p', billingUnit: 'area' as const, quantity: '10.00', widthMm: '100', heightMm: '100', quantityValue: 0.5 };
  it('parça adedi yazılır; asgari ücret ölçüsü gerçek ölçü gibi yazılmaz', () => {
    expect(jobMeasureText(min)).toBe('10 adet · 0,1 m²');
    expect(jobMeasureText(min, { billed: true })).toBe('10 adet · 0,1 m² · ücret 0,5 m² (asgari)');
    expect(jobMeasureText({ ...min, quantityValue: 0.1 }, { billed: true })).toBe('10 adet · 0,1 m²');
  });
  it('rulo, süre ve hizmet', () => {
    expect(jobMeasureText({ plateId: 'p', billingUnit: 'length', quantity: 4, lengthM: '2.5', quantityValue: 10 })).toBe('4 adet × 2,5 m · 10 m');
    expect(jobMeasureText({ plateId: 'p', billingUnit: 'length', quantity: 12, quantityValue: 12 })).toBe('12 m');
    expect(jobMeasureText({ plateId: 'p', billingUnit: 'time', quantity: 3, durationMinutes: 90, quantityValue: 1.5 })).toBe('3 adet · 90 dk');
    expect(jobMeasureText({ billingUnit: 'area', quantity: 3, quantityValue: 3 })).toBe('3 m²');
    expect(jobMeasureText({ plateId: 'p', billingUnit: 'piece', quantity: 5, quantityValue: 5 })).toBe('5 adet');
  });
});
