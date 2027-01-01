import { allocate } from './allocate';
import { balancesOf, balancesText, moneyText, setBalance } from './currency';

const tl = (c: string) => ({ TRY: 1, USD: 42, EUR: 50 })[c] ?? NaN;
const usd = (c: string) => tl(c) / 42;

describe('allocate', () => {
  it('dolar borcuna TL tahsilat: kurla düşer', () => {
    expect(allocate(21000, 'TRY', { USD: 1000 }, tl)).toEqual([{ currency: 'USD', amount: 500, paid: 21000, rate: 42 }]);
  });
  it('dolar borcuna dolar: kur yok', () => {
    expect(allocate(300, 'USD', { USD: 1000, TRY: 50 }, usd)).toEqual([{ currency: 'USD', amount: 300, paid: 300, rate: 1 }]);
  });
  it('önce aynı birimdeki borç, artanla öbürü kapanır', () => {
    expect(allocate(26000, 'TRY', { TRY: 5000, USD: 1000 }, tl)).toEqual([
      { currency: 'TRY', amount: 5000, paid: 5000, rate: 1 },
      { currency: 'USD', amount: 500, paid: 21000, rate: 42 },
    ]);
  });
  it('fazlası alınan birimde alacak kalır, borç kuruşu kuruşuna kapanır', () => {
    expect(allocate(43000, 'TRY', { USD: 1000 }, tl)).toEqual([
      { currency: 'USD', amount: 1000, paid: 42000, rate: 42 },
      { currency: 'TRY', amount: 1000, paid: 1000, rate: 1 },
    ]);
  });
  it('TL borcu dolarla tam kapatılınca yuvarlama kalıntısı bırakmaz', () => {
    const [a] = allocate(119.05, 'USD', { TRY: 5000 }, usd, [{ currency: 'TRY', paid: 119.05 }]);
    expect(a.amount).toBe(5000);
  });
  it('elle verilen dağılım ve anlaşılan kur geçerlidir', () => {
    expect(allocate(20500, 'TRY', { TRY: 9000, USD: 1000 }, tl, [{ currency: 'USD', paid: 20500, rate: 41 }])).toEqual([
      { currency: 'USD', amount: 500, paid: 20500, rate: 41 },
    ]);
  });
  it('borç yoksa para kendi biriminde alacak olur', () => {
    expect(allocate(100, 'EUR', { TRY: -50 }, tl)).toEqual([{ currency: 'EUR', amount: 100, paid: 100, rate: 1 }]);
  });
});

describe('bakiyeler', () => {
  it('hesap birimi kendi sütununda, öbürleri ayrı durur; sıfırlanan birim silinir', () => {
    const c: { currentBalance: number; otherBalances: Record<string, number> } = { currentBalance: 5000, otherBalances: {} };
    setBalance(c, 'USD', 1000);
    expect(balancesOf(c)).toEqual({ TRY: 5000, USD: 1000 });
    expect(balancesText(balancesOf(c))).toBe('₺5.000,00 + $1.000,00');
    setBalance(c, 'USD', 0);
    expect(c).toEqual({ currentBalance: 5000, otherBalances: {} });
  });
  it('eksi tutar ve boş bakiye', () => {
    expect(balancesText({ TRY: 100, USD: -5 })).toBe('₺100,00 - $5,00');
    expect(balancesText({}, 'USD')).toBe('$0,00');
    expect(moneyText(-1250.5, 'EUR')).toBe('-€1.250,50');
  });
});
