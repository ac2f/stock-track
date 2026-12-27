import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { changedDay, isoDay } from './format';

describe('kaydın günü (tarih alanı)', () => {
  const tz = process.env.TZ;
  beforeEach(() => {
    process.env.TZ = 'Europe/Istanbul';
  });
  afterEach(() => {
    if (tz === undefined) delete process.env.TZ;
    else process.env.TZ = tz;
  });

  it('gece yarısından sonraki kayıt yerel gününde görünür', () => {
    expect(isoDay('2026-12-20T22:30:00.000Z')).toBe('2026-12-21');
    expect(isoDay('2026-12-20T12:00:00.000Z')).toBe('2026-12-20');
  });

  it('saatsiz girilen gün kaymaz; boş kayıt boş kalır', () => {
    expect(isoDay('2026-12-20')).toBe('2026-12-20');
    expect(isoDay('2026-12-20T00:00:00.000Z')).toBe('2026-12-20');
    expect(isoDay(null)).toBeUndefined();
  });

  it('değişmeyen gün gönderilmez', () => {
    expect(changedDay('2026-12-20T22:30:00.000Z', '2026-12-21')).toBeUndefined();
    expect(changedDay('2026-12-20T22:30:00.000Z', '2026-12-22')).toBe('2026-12-22');
    expect(changedDay(null, '2026-12-22')).toBe('2026-12-22');
    expect(changedDay('2026-12-20T22:30:00.000Z', '')).toBeUndefined();
  });
});
