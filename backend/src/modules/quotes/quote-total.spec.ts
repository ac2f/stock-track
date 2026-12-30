import { quoteContentText, quoteDebt, splitTotal } from './quote-total';

const job = (status: string, totalCost: number, baseTotalCost = totalCost) => ({ status, totalCost, baseTotalCost });

describe('splitTotal', () => {
  it('payların toplamı kuruşu kuruşuna toplamdır', () => {
    for (const [total, w] of [[100, [1, 1, 1]], [12500, [3217.4, 900, 0, 55]], [0.02, [1, 1, 1]], [999.99, [0, 0]]] as const) {
      const s = splitTotal(total, [...w]);
      expect(Math.round(s.reduce((a, b) => a + b, 0) * 100)).toBe(Math.round(total * 100));
    }
  });
  it('ağırlığa göre, ağırlık yoksa eşit dağıtır', () => {
    expect(splitTotal(300, [2, 1])).toEqual([200, 100]);
    expect(splitTotal(300, [0, 0])).toEqual([150, 150]);
    expect(splitTotal(300, [NaN, 1])).toEqual([0, 300]);
  });
});

describe('quoteDebt', () => {
  const base = { payable: 12500, subtotal: 12500, sale: null };
  it('bütün işler bitmeden yazılmaz', () => {
    expect(quoteDebt({ ...base, jobs: [job('completed', 2500), job('pending', 10000)] })).toEqual({ ready: false, amount: 12500 });
    expect(quoteDebt({ ...base, jobs: [job('completed', 2500), job('completed', 10000)] })).toEqual({ ready: true, amount: 12500 });
  });
  it('iptal edilen işin payı düşer, hepsi iptalse borç yoktur', () => {
    expect(quoteDebt({ ...base, jobs: [job('completed', 2500), job('cancelled', 10000)] })).toEqual({ ready: true, amount: 2500 });
    expect(quoteDebt({ ...base, jobs: [job('cancelled', 12500)] })).toEqual({ ready: true, amount: 0 });
  });
  it('işi olmayan teklif hemen yazılır', () => {
    expect(quoteDebt({ ...base, sale: { amount: 12500, base: 12500 }, jobs: [] })).toEqual({ ready: true, amount: 12500 });
  });
  it('KDV ve tevkifat dahil edilecek tutar, kuruş farkında oynamaz', () => {
    expect(quoteDebt({ payable: 15000, subtotal: 12500, sale: { amount: 2500.01, base: 2500.01 }, jobs: [job('completed', 10000)] }).amount).toBe(15000);
    expect(quoteDebt({ payable: 15000, subtotal: 12500, sale: null, jobs: [job('completed', 6250), job('cancelled', 6250)] }).amount).toBe(7500);
  });
  it('dövizli teklif ana para birimine çevrilir', () => {
    expect(quoteDebt({ payable: 100, subtotal: 100, sale: null, jobs: [job('completed', 40, 1600), job('completed', 60, 2400)] }).amount).toBe(4000);
  });
});

it('açıklama: içerik bir kez yazılır', () => {
  expect(quoteContentText('1042', ['ışıklı tabela', 'montaj', 'montaj', ' '])).toBe('Teklif 1042: ışıklı tabela, montaj');
});
