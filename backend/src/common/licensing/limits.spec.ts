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
    expect(DEFAULT_LIMITS).toEqual({ branches: 1, employees: 1, devices: 2 });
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
    const s = summarize({ branches: 1, employees: 1, devices: 2 }, { branches: 0, employees: 3, devices: 2 });
    expect(s.over).toEqual(['employees']);
    expect(s.remaining).toEqual({ branches: 1, employees: 0, devices: 0 });
  });

  it('öncelik: işletmeye özel > paket > varsayılan; null sınırsızdır', () => {
    expect(resolveLimits(null, {})).toEqual(DEFAULT_LIMITS);
    expect(resolveLimits({ branches: 5, employees: null, devices: 9 }, { devices: 3 })).toEqual({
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
});
