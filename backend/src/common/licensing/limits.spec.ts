import {
  canAdd,
  DEFAULT_LIMITS,
  isOver,
  limitReachedMessage,
  mergeOverride,
  readOverride,
  remaining,
  resolveLimits,
  summarize,
} from './limits';

describe('işletme limitleri', () => {
  it('öntanımlılar: 1 şube, 1 çalışan, 2 cihaz', () => {
    expect(DEFAULT_LIMITS).toEqual({ branches: 1, employees: 1, devices: 2, stockItems: 50, pendingQuotes: 2, customers: 50, showcaseFeatured: 1, notificationsPerDay: 200, priceStrategies: 1 });
  });

  it('sınırda eklenebilir, bir fazlası eklenemez', () => {
    expect(canAdd(1, 0)).toBe(true);
    expect(canAdd(1, 1)).toBe(false);
    expect(canAdd(2, 2)).toBe(false);
    expect(canAdd(null, 9999)).toBe(true);
    expect(canAdd(0, 0)).toBe(false);
  });

  it('kalan hak aşımda 0, sınırsızda null', () => {
    expect(remaining(2, 1)).toBe(1);
    expect(remaining(1, 5)).toBe(0);
    expect(remaining(null, 5)).toBeNull();
  });

  it('mevcut kullanım limiti aşıyorsa "aşım" sayılır, sınırdaki değil', () => {
    expect(isOver(1, 2)).toBe(true);
    expect(isOver(1, 1)).toBe(false);
    expect(isOver(null, 100)).toBe(false);
    const s = summarize(
      { ...DEFAULT_LIMITS, branches: 1, employees: 1, devices: 2 },
      { branches: 0, employees: 3, devices: 2, stockItems: 12, pendingQuotes: 1, customers: 30, showcaseFeatured: 1, notificationsPerDay: 10, priceStrategies: 1 },
    );
    expect(s.over).toEqual(['employees']);
    expect(s.remaining).toEqual({ branches: 1, employees: 0, devices: 0, stockItems: 38, pendingQuotes: 1, customers: 20, showcaseFeatured: 0, notificationsPerDay: 190, priceStrategies: 0 });
  });

  it('öncelik: işletmeye özel > paket > varsayılan; null sınırsızdır', () => {
    expect(resolveLimits(null, {})).toEqual(DEFAULT_LIMITS);
    expect(resolveLimits({ branches: 5, employees: null, devices: 9 }, { devices: 3 })).toEqual({
      ...DEFAULT_LIMITS,
      branches: 5,
      employees: null,
      devices: 3,
    });
    expect(resolveLimits({ employees: 4 }, { employees: null }).employees).toBeNull();
  });

  it('geçersiz özel değerler yok sayılır', () => {
    expect(readOverride({ devices: -1, branches: 1.5, employees: 'x', zzz: 3 })).toEqual({});
    expect(readOverride([1, 2])).toEqual({});
    expect(readOverride({ devices: 0 })).toEqual({ devices: 0 });
  });

  it('yama: sayı yazar, null sınırsız yapar, "plan" özel değeri kaldırır', () => {
    const base = { devices: 5, employees: 2 };
    expect(mergeOverride(base, { devices: 'plan', branches: null })).toEqual({ employees: 2, branches: null });
  });

  it('dolu limit iletisi Türkçe ve sayıları içerir', () => {
    expect(limitReachedMessage('employees', 1, 1)).toContain('1/1');
    expect(limitReachedMessage('devices', 2, 2)).toContain('cihaz');
    expect(limitReachedMessage('branches', 1, 1)).toContain('Şube');
  });

  it('kullanım limitleri: varsayılanlar 50/2/50 ve ileti kayıt sayısını anlatır', () => {
    expect(DEFAULT_LIMITS.stockItems).toBe(50);
    expect(DEFAULT_LIMITS.pendingQuotes).toBe(2);
    expect(DEFAULT_LIMITS.customers).toBe(50);
    expect(limitReachedMessage('stockItems', 50, 48, 5)).toContain('48/50');
    expect(limitReachedMessage('stockItems', 50, 48, 5)).toContain('5 kayıt');
    expect(limitReachedMessage('pendingQuotes', 2, 2)).toContain('Bekleyen teklif');
    expect(limitReachedMessage('customers', 50, 50)).toContain('cari');
  });

  it('yeni limit anahtarları işletmeye özel değer olarak okunur/yamalanır', () => {
    expect(readOverride({ stockItems: 200, pendingQuotes: null, customers: 'x' })).toEqual({
      stockItems: 200,
      pendingQuotes: null,
    });
    expect(mergeOverride({ stockItems: 200 }, { stockItems: 'plan', customers: 80 })).toEqual({ customers: 80 });
  });
});
