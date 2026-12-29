import { describe, expect, it } from 'vitest';
import { discountOf, roundingOptions } from './discount';

describe('cari indirimi', () => {
  it('küsurat hep aşağı iner, aynı sonuç bir kez çıkar', () => {
    expect(roundingOptions(12347.6)).toEqual([
      { label: 'Kuruşu sil', target: 12347, discount: 0.6 },
      { label: "10'a indir", target: 12340, discount: 7.6 },
      { label: "50'ye indir", target: 12300, discount: 47.6 },
    ]);
    expect(roundingOptions(12380).map((o) => o.target)).toEqual([12350, 12300]);
  });

  it('yuvarlak borçta ve borcu tümüyle silecekse düğme yok', () => {
    expect(roundingOptions(1000)).toEqual([]);
    expect(roundingOptions(0.6)).toEqual([]);
    expect(roundingOptions(-50)).toEqual([]);
    expect(roundingOptions(80.25).map((o) => o.target)).toEqual([80, 50]);
  });

  it('tutar, yüzde, şu tutara indir', () => {
    expect(discountOf('amount', '250', 1000)).toEqual({ discount: 250 });
    expect(discountOf('percent', '5', 12347.6)).toEqual({ discount: 617.38 });
    expect(discountOf('target', '12000', 12347.6)).toEqual({ discount: 347.6 });
    expect(discountOf('amount', '', 1000)).toEqual({});
  });

  it('borcu aşan ya da artıran indirim olmaz', () => {
    expect(discountOf('amount', '1000.01', 1000).error).toBeTruthy();
    expect(discountOf('percent', '101', 1000).error).toBeTruthy();
    expect(discountOf('target', '1000', 1000).error).toBeTruthy();
    expect(discountOf('amount', '1000', 1000)).toEqual({ discount: 1000 });
  });
});
