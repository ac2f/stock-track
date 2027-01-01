import { describe, expect, it } from 'vitest';
import { editGrouped, groupText, normalizeNumber, numberProblem, numberText, parseNumber } from './numberText';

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

  it('milyonluk sayı tuş tuş yazılırken hiçbir adımda reddedilmez', () => {
    for (const full of ['1.250.000', '1.250.000,50', '12.345.678', '1,250,000.50']) {
      for (let i = 1; i <= full.length; i++) expect(normalizeNumber(full.slice(0, i)), full.slice(0, i)).not.toBeNull();
    }
    expect(normalizeNumber('1.250.')).toBe('1250');
    expect(normalizeNumber('1.250.000')).toBe('1250000');
    expect(normalizeNumber('1.250.000,50')).toBe('1250000.50');
    expect(normalizeNumber('1.25.3')).toBeNull();
    expect(normalizeNumber('1,2,3')).toBeNull();
  });
});

describe('tutar kutusu (binlik ayırıcı)', () => {
  /** Tuş tuş yazar; kutudaki metni ve okunan sayıyı döner. */
  const type = (keys: string, from = '') => {
    let shown = from;
    for (const k of keys) shown = editGrouped(shown, shown + k);
    return [shown, normalizeNumber(shown)];
  };
  it('yazarken ayırır, değer bozulmaz', () => {
    expect(type('12500,50')).toEqual(['12.500,50', '12500.50']);
    expect(type('1250000')).toEqual(['1.250.000', '1250000']);
    expect(type('1.250.000')).toEqual(['1.250.000', '1250000']);
    expect(type('1.250,5')).toEqual(['1.250,5', '1250.5']);
    expect(type('12500.50')[1]).toBe('12500.50');
    expect(type('12.5')).toEqual(['12.5', '12.5']);
    expect(type('0,75')).toEqual(['0,75', '0.75']);
    expect(type('0', '1.250')).toEqual(['12.500', '12500']);
  });
  it('silme, araya yazma ve yapıştırma', () => {
    expect(editGrouped('1.250', '1.25')).toBe('125');
    expect(editGrouped('1.250', '1.30')).toBe('130');
    expect(editGrouped('12.500', '12500')).toBe('12.500');
    expect(editGrouped('1.250', '1.9250')).toBe('19.250');
    expect(editGrouped('1.250', '1.2,50')).toBe('12,50');
    expect(editGrouped('1.250', '3.400,75')).toBe('3.400,75');
    expect(editGrouped('', '1,250.50')).toBe('1,250.50');
    expect(groupText('1250.5')).toBe('1250.5');
    expect(groupText('-1250,5')).toBe('-1.250,5');
  });
});

