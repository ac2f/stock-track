import { describe, expect, it } from 'vitest';
import { seedKey } from './useSeed';

describe('seedKey', () => {
  it('yeniden gelen ama içeriği aynı olan tohum formu yeniden doldurmaz', () => {
    expect(seedKey({ rate: 20, perms: { stock: 'write' } })).toBe(seedKey({ rate: 20, perms: { stock: 'write' } }));
  });
  it('forma giren değer değişince doldurur', () => {
    expect(seedKey({ rate: 20 })).not.toBe(seedKey({ rate: 10 }));
  });
  it('veri gelmeden doldurmaz; boş değerli veri geçerlidir', () => {
    expect(seedKey(undefined)).toBeNull();
    expect(seedKey(null)).toBeNull();
    expect(seedKey('')).not.toBeNull();
  });
});
