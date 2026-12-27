import { describe, expect, it } from 'vitest';
import { purchaseChanges } from './purchaseChanges';

const order = {
  supplierId: 's1',
  purchaseDate: '2026-01-10T00:00:00.000Z',
  note: 'irsaliye 5',
  items: [
    { id: 'a', plateId: 'p1', quantity: 10, unitPrice: 18000, lineTotal: 180000 },
    { id: 'b', plateId: 'p2', quantity: 1, unitPrice: 50, lineTotal: 50 },
  ],
};
const same = { supplierId: 's1', day: '2026-01-10', note: 'irsaliye 5', prices: { a: '18000', b: '50' } };

describe('purchaseChanges', () => {
  it('değişen yoksa gönderilecek bir şey yok', () => expect(purchaseChanges(order, same)).toBeNull());
  it('yalnız değişen kalemin fiyatı gider', () =>
    expect(purchaseChanges(order, { ...same, prices: { a: '1800', b: '50' } })).toEqual({ items: [{ id: 'a', unitPrice: 1800 }] }));
  it('silinen not boş metin, değişen gün ve tedarikçi gider', () =>
    expect(purchaseChanges(order, { ...same, supplierId: 's2', day: '2026-01-05', note: ' ' })).toEqual({
      supplierId: 's2',
      purchaseDate: '2026-01-05',
      note: '',
    }));
  it('boş bırakılan fiyat 0 sayılıp gönderilmez', () =>
    expect(purchaseChanges(order, { ...same, prices: { a: '', b: '50' } })).toBeNull());
});
