import { describe, expect, it } from 'vitest';
import { lineUnitPrice } from './lineUnitPrice';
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
const same = { supplierId: 's1', day: '2026-01-10', note: 'irsaliye 5', prices: { a: '18000', b: '50' }, quantities: { a: '10', b: '1' } };

describe('purchaseChanges', () => {
  it('değişen yoksa gönderilecek bir şey yok', () => expect(purchaseChanges(order, same)).toBeNull());
  it('yalnız değişen kalemin fiyatı gider', () =>
    expect(purchaseChanges(order, { ...same, prices: { a: '1800', b: '50' } })).toEqual({ items: [{ id: 'a', unitPrice: 1800 }] }));
  it('yalnız değişen miktar gider; 0 kalemi çıkarır, boş gönderilmez', () => {
    expect(purchaseChanges(order, { ...same, quantities: { a: '8', b: '0' } })).toEqual({
      items: [
        { id: 'a', quantity: 8 },
        { id: 'b', quantity: 0 },
      ],
    });
    expect(purchaseChanges(order, { ...same, quantities: { a: '', b: '1' } })).toBeNull();
  });
  it('silinen not boş metin, değişen gün ve tedarikçi gider', () =>
    expect(purchaseChanges(order, { ...same, supplierId: 's2', day: '2026-01-05', note: ' ' })).toEqual({
      supplierId: 's2',
      purchaseDate: '2026-01-05',
      note: '',
    }));
  it('boş bırakılan fiyat 0 sayılıp gönderilmez', () =>
    expect(purchaseChanges(order, { ...same, prices: { a: '', b: '50' } })).toBeNull());
  it('kuruşun altındaki birim fiyat (0,125) yuvarlanmış görünmez, dokunulmadıkça gitmez', () => {
    const o = { ...order, items: [{ id: 'a', plateId: 'p1', quantity: 1000, unitPrice: 0.13, lineTotal: 125 }] };
    expect(lineUnitPrice(o.items[0])).toBe(0.125);
    const form = { ...same, prices: { a: '0.125' }, quantities: { a: '1000' } };
    expect(purchaseChanges(o, form)).toBeNull();
    expect(purchaseChanges(o, { ...form, prices: { a: '0.135' } })).toEqual({ items: [{ id: 'a', unitPrice: 0.135 }] });
    // Fark yuvarlamadan gelmiyorsa saklanan fiyat geçerlidir.
    expect(lineUnitPrice({ quantity: 1.23, unitPrice: 100, lineTotal: 123.4 })).toBe(100);
    expect(lineUnitPrice({ quantity: 0.33, unitPrice: 10.01, lineTotal: 3.3 })).toBe(10.01);
  });
  it('peşin alım borca çevrilir; vade yalnız borçta gider, boşaltılınca 0 olur', () => {
    expect(purchaseChanges(order, { ...same, onCredit: true, term: '30' })).toEqual({ onCredit: true, paymentTermDays: 30 });
    expect(purchaseChanges({ ...order, onCredit: true, paymentTermDays: 30 }, { ...same, onCredit: true, term: '' })).toEqual({ paymentTermDays: 0 });
    expect(purchaseChanges(order, { ...same, onCredit: false, term: '30' })).toBeNull();
    // Peşin alımda duran varsayılan vade sayılmaz: yazılan vade, aynı sayı olsa da gider.
    const cash = { ...order, onCredit: false, paymentTermDays: 30 };
    expect(purchaseChanges(cash, { ...same, onCredit: true, term: '30' })).toEqual({ onCredit: true, paymentTermDays: 30 });
    expect(purchaseChanges(cash, { ...same, onCredit: true, term: '' })).toEqual({ onCredit: true });
  });
});
