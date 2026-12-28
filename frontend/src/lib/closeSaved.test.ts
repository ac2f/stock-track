import { describe, expect, it } from 'vitest';
import { closeSaved, withoutSent } from './closeSaved';

describe('closeSaved', () => {
  const key = (f: { id: string | null }) => f.id;

  it('kaydedilen form kapanır', () => {
    expect(closeSaved(key, 'a')({ id: 'a' })).toBeNull();
    expect(closeSaved(key, null)({ id: null })).toBeNull();
  });

  it('kayıt sürerken açılan başka form olduğu gibi kalır', () => {
    const open = { id: 'b' };
    expect(closeSaved(key, 'a')(open)).toBe(open);
    expect(closeSaved(key, null)(open)).toBe(open);
  });

  it('form zaten kapalıysa kapalı kalır', () => {
    expect(closeSaved(key, null)(null)).toBeNull();
  });
});

describe('withoutSent', () => {
  it('gönderim sürerken eklenen kalem listede kalır', () => {
    const [a, b, c] = [{ n: 1 }, { n: 2 }, { n: 1 }];
    expect(withoutSent([a, b, c], [a, b])).toEqual([c]);
  });

  it('miktarı sonradan değişen kalem anahtarıyla tanınır', () => {
    expect(withoutSent([{ id: 'x', q: 5 }, { id: 'y', q: 1 }], [{ id: 'x', q: 1 }], (l) => l.id)).toEqual([{ id: 'y', q: 1 }]);
  });
});
