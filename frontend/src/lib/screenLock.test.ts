import { describe, expect, it } from 'vitest';
import { idleLimitMs, idleLeftMs } from './screenLock';

const MIN = 60_000;
describe('ekran kilidi süresi', () => {
  it('son işlemden bu yana geçen süreye göre kalan zaman', () => {
    expect(idleLeftMs(0, 2 * MIN, 5)).toBe(3 * MIN);
    expect(idleLeftMs(0, 5 * MIN, 5)).toBe(0);
  });
  it('bilgisayar saatlerce uyuduysa süre dolmuştur', () => {
    expect(idleLeftMs(0, 180 * MIN, 5)).toBe(0);
  });
  it('kayıtlı işlem yoksa ya da saat geri alındıysa süre baştan başlar', () => {
    expect(idleLeftMs(null, 180 * MIN, 5)).toBe(5 * MIN);
    expect(idleLeftMs(200 * MIN, 180 * MIN, 5)).toBe(5 * MIN);
  });
  it('en az bir dakika; geçersiz süre 5 dakikadır', () => {
    expect(idleLimitMs(0.2)).toBe(MIN);
    expect(idleLimitMs(Number.NaN)).toBe(5 * MIN);
  });
});
