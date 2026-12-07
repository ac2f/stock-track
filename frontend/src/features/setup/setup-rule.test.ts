import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readSetupNever, setupNeverKey, shopAgeDays, shouldAutoOpenSetup, writeSetupNever, SETUP_AUTO_OPEN_DAYS } from './setup-rule';

const NOW = new Date('2026-12-20T12:00:00Z');
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
const base = { isShopAdmin: true, shopCreatedAt: daysAgo(3), status: 'pending' as const, neverShowServer: false, neverShowLocal: false, now: NOW };

describe('kurulum sihirbazı otomatik açılış kuralı', () => {
  it('yeni işletmenin yöneticisine bekleyen kurulumda açılır', () => {
    expect(shouldAutoOpenSetup(base)).toBe(true);
  });

  it('13 gün: açılır; 14 ve 15 gün: hiç açılmaz', () => {
    expect(shouldAutoOpenSetup({ ...base, shopCreatedAt: daysAgo(13) })).toBe(true);
    expect(shouldAutoOpenSetup({ ...base, shopCreatedAt: daysAgo(SETUP_AUTO_OPEN_DAYS) })).toBe(false);
    expect(shouldAutoOpenSetup({ ...base, shopCreatedAt: daysAgo(15) })).toBe(false);
  });

  it('"bir daha gösterme": sunucuda ya da bu cihazda işaretliyse açılmaz (iki cihazda tutarlı)', () => {
    expect(shouldAutoOpenSetup({ ...base, neverShowServer: true })).toBe(false);
    expect(shouldAutoOpenSetup({ ...base, neverShowLocal: true })).toBe(false);
  });

  it('çalışana açılmaz', () => {
    expect(shouldAutoOpenSetup({ ...base, isShopAdmin: false })).toBe(false);
  });

  it('tamamlanmış ya da ertelenmiş kurulumda açılmaz', () => {
    expect(shouldAutoOpenSetup({ ...base, status: 'completed' })).toBe(false);
    expect(shouldAutoOpenSetup({ ...base, status: 'dismissed' })).toBe(false);
  });

  it('hesap tarihi bilinmiyor/bozuksa açılmaz', () => {
    expect(shouldAutoOpenSetup({ ...base, shopCreatedAt: null })).toBe(false);
    expect(shouldAutoOpenSetup({ ...base, shopCreatedAt: 'bozuk' })).toBe(false);
    expect(shopAgeDays(undefined)).toBe(Infinity);
  });
});

describe('bu cihazdaki "bir daha gösterme" bayrağı', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      get length() { return m.size; },
    });
  });

  it('kullanıcı + işletme başınadır', () => {
    expect(setupNeverKey('u1', 's1')).toBe('st_setup_never:u1:s1');
    writeSetupNever('u1', 's1');
    expect(readSetupNever('u1', 's1')).toBe(true);
    expect(readSetupNever('u2', 's1')).toBe(false);
    expect(readSetupNever('u1', 's2')).toBe(false);
  });

  it('kullanıcı/işletme bilinmiyorsa yazılmaz ve okunmaz', () => {
    writeSetupNever(undefined, 's1');
    expect(localStorage.length).toBe(0);
    expect(readSetupNever(undefined, 's1')).toBe(false);
  });
});
