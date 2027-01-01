import { describe, expect, it } from 'vitest';
import { allocate, balancesOf, balancesText, totalIn } from './money';

const rates = { TRY: 1, USD: 42, EUR: 50 };
const inTry = (c: string) => rates[c as 'USD'] ?? 0;

describe('çok birimli bakiye', () => {
  it('birimler ayrı yazılır, toplam güncel kurla', () => {
    const b = balancesOf({ currentBalance: '5000.00', otherBalances: { USD: 1000, EUR: 0 } });
    expect(b).toEqual({ TRY: 5000, USD: 1000 });
    expect(balancesText(b)).toBe('₺5.000,00 + $1.000,00');
    expect(totalIn(b, 'TRY', rates)).toBe(47000);
    expect(totalIn(b, 'GBP', rates)).toBeNull();
  });
});

describe('tahsilatın dağılımı', () => {
  it('önce aynı birimdeki borç, artanla öbürü', () => {
    expect(allocate(26000, 'TRY', { TRY: 5000, USD: 1000 }, inTry)).toEqual([
      { currency: 'TRY', paid: 5000, amount: 5000, rate: 1 },
      { currency: 'USD', paid: 21000, amount: 500, rate: 42 },
    ]);
  });
  it('fazlası kendi biriminde alacak kalır', () => {
    expect(allocate(50000, 'TRY', { USD: 1000 }, inTry)).toEqual([
      { currency: 'USD', paid: 42000, amount: 1000, rate: 42 },
      { currency: 'TRY', paid: 8000, amount: 8000, rate: 1 },
    ]);
  });
  it('ekranda değiştirilen dağılım ve kur aynen kullanılır', () => {
    expect(allocate(4000, 'TRY', { TRY: 5000, USD: 1000 }, inTry, [{ currency: 'USD', paid: 4000, rate: 40 }])).toEqual([
      { currency: 'USD', paid: 4000, amount: 100, rate: 40 },
    ]);
  });
  it('kuru bilinmeyen borca para ayrılmaz', () => {
    expect(allocate(100, 'TRY', { GBP: 10 }, inTry)).toEqual([{ currency: 'TRY', paid: 100, amount: 100, rate: 1 }]);
  });
});
