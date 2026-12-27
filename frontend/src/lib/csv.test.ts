import { describe, expect, it } from 'vitest';
import { toCsv } from './csv';

describe('toCsv', () => {
  it('sayıyı virgüllü yazar, formülü etkisizleştirir', () => {
    expect(toCsv([['Tutar', 1250.5], ['=1+1', -3], ['x', 0]])).toBe(
      '\uFEFF"Tutar";"1250,5"\r\n"\'=1+1";"-3"\r\n"x";"0"',
    );
  });
});
