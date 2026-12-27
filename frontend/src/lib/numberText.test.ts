import { describe, expect, it } from 'vitest';
import { normalizeNumber, numberProblem, numberText, parseNumber } from './numberText';

describe('Türkçe sayı yazımı', () => {
  it.each([
    ['1.250', '1250'],
    ['1.250,50', '1250.50'],
    ['1,250.50', '1250.50'],
    ['12.500.000', '12500000'],
    ['12,5', '12.5'],
    ['12.5', '12.5'],
    ['1250.5', '1250.5'],
    ['1250,5', '1250.5'],
    ['0.125', '0.125'],
    ['0,125', '0.125'],
    ['1,250', '1.250'],
    ['1250.125', '1250.125'],
    [' 1 250 ', '1250'],
    ['-10', '-10'],
    ['12,', '12'],
    [',5', '0.5'],
    ['', ''],
    ['-', ''],
  ])('%s → %s', (raw, want) => expect(normalizeNumber(raw)).toBe(want));

  it.each(['abc', '1,2,3', '1.2.3', '1.250,5,0', '5-3', '1e5'])('%s geçersizdir', (raw) => {
    expect(normalizeNumber(raw)).toBeNull();
    expect(parseNumber(raw)).toBeNull();
  });

  it('kutuda gösterilen sayı geri okununca aynı kalır', () => {
    for (const n of [0, 1.125, 1250, 12.5, 0.001, 1234.567, -3.25, 99999999.99, 1e-7]) expect(parseNumber(numberText(n))).toBe(n);
    expect(numberText('12.5000')).toBe('12,5000');
    expect(numberText(null)).toBe('');
    expect(numberText(NaN)).toBe('');
  });

  it('sınırlar', () => {
    expect(numberProblem('0', { min: 1 })).toContain('En az 1');
    expect(numberProblem('101', { max: 100 })).toContain('En çok 100');
    expect(numberProblem('2.5', {})).toContain('Tam sayı');
    expect(numberProblem('2.5', { step: 'any' })).toBe('');
    expect(numberProblem('19.99', { min: 0, step: '0.01' })).toBe('');
    expect(numberProblem('', { min: 1 })).toBe('');
  });
});
