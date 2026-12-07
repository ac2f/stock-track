import { describe, expect, it } from 'vitest';
import { subscriptionDaysLeft } from './AccountGate';

describe('abonelik bandı: kalan gün', () => {
  const now = new Date(2026, 11, 7, 12, 0, 0);
  it('bitişe kalan gün hesaplanır', () => {
    expect(subscriptionDaysLeft('2026-12-14', now)).toBe(7);
    expect(subscriptionDaysLeft('2026-12-07', now)).toBe(0);
    expect(subscriptionDaysLeft('2026-12-06', now)).toBe(-1);
  });
  it('süresiz ya da bozuk tarih null', () => {
    expect(subscriptionDaysLeft(null, now)).toBeNull();
    expect(subscriptionDaysLeft('abc', now)).toBeNull();
  });
});
