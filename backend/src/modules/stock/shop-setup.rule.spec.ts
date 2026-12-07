import { SETUP_AUTO_OPEN_DAYS, shopAgeDays, shouldAutoOpenSetup } from './shop-setup.rule';

const NOW = new Date('2026-12-20T12:00:00Z');
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000);
const base = { isAdmin: true, shopCreatedAt: daysAgo(3), status: 'pending' as const, neverShow: false, now: NOW };

describe('kurulum sihirbazı otomatik açılış kuralı', () => {
  it('yeni (3 günlük) işletmenin yöneticisine bekleyen kurulumda açılır', () => {
    expect(shouldAutoOpenSetup(base)).toBe(true);
  });

  it('13 gün: açılır; 14 gün ve 15 gün: hiç açılmaz', () => {
    expect(shouldAutoOpenSetup({ ...base, shopCreatedAt: daysAgo(13) })).toBe(true);
    expect(shouldAutoOpenSetup({ ...base, shopCreatedAt: daysAgo(SETUP_AUTO_OPEN_DAYS) })).toBe(false);
    expect(shouldAutoOpenSetup({ ...base, shopCreatedAt: daysAgo(15) })).toBe(false);
  });

  it('"bir daha gösterme" işaretliyse açılmaz', () => {
    expect(shouldAutoOpenSetup({ ...base, neverShow: true })).toBe(false);
  });

  it('çalışana (yönetici olmayana) hiç açılmaz', () => {
    expect(shouldAutoOpenSetup({ ...base, isAdmin: false })).toBe(false);
  });

  it('tamamlanmış ya da ertelenmiş kurulumda açılmaz', () => {
    expect(shouldAutoOpenSetup({ ...base, status: 'completed' })).toBe(false);
    expect(shouldAutoOpenSetup({ ...base, status: 'dismissed' })).toBe(false);
  });

  it('hesap tarihi bilinmiyorsa açılmaz', () => {
    expect(shouldAutoOpenSetup({ ...base, shopCreatedAt: null })).toBe(false);
    expect(shouldAutoOpenSetup({ ...base, shopCreatedAt: 'bozuk' })).toBe(false);
    expect(shopAgeDays(undefined)).toBe(Infinity);
  });
});
