import { describe, expect, it } from 'vitest';
import type { QuoteItemInput } from '../types';
import { applyBulk, bulkEmpty, bulkPrice, bulkSkipped, commonOf, EMPTY_BULK, type BulkContext } from './bulkLines';

const round = (n: number) => Math.round(n * 100) / 100;
const sheet: BulkContext = { materialUnit: 'area', round };
const none: BulkContext = { round };
const line = (p: Partial<QuoteItemInput> & { adhoc?: boolean }) => ({ lineKind: 'sale', quantity: 1, unitPrice: 100, ...p }) as QuoteItemInput & { adhoc?: boolean };

describe('toplu uygulama', () => {
  it('yalnız doldurulan alan değişir', () => {
    const a = line({ plateId: 'p', widthMm: 100, heightMm: 200, description: 'eski', consumeWhole: true });
    expect(applyBulk(a, { ...EMPTY_BULK, widthMm: '500' }, sheet)).toEqual({ ...a, widthMm: 500 });
    expect(applyBulk(a, EMPTY_BULK, sheet)).toEqual(a);
  });

  it('fiyat: yeni fiyat, yüzde, tutar ekle; eksiye düşmez, boşsa değişmez', () => {
    expect(bulkPrice(200, { priceMode: 'set', price: '0' }, round)).toBe(0);
    expect(bulkPrice(200, { priceMode: 'percent', price: '-10' }, round)).toBe(180);
    expect(bulkPrice(200, { priceMode: 'add', price: '12.5' }, round)).toBe(212.5);
    expect(bulkPrice(200, { priceMode: 'add', price: '-500' }, round)).toBe(0);
    expect(bulkPrice(200, { priceMode: 'percent', price: '' }, round)).toBe(200);
  });

  it('kalemde olmayan alan yazılmaz: hizmette ebat, tabakanın m² satışında adet, metreyle satışta adet', () => {
    const v = { ...EMPTY_BULK, widthMm: '500', quantity: '4', consume: 'cut' as const };
    const service = line({ lineKind: 'service', billingUnit: 'length', quantity: 2 });
    expect(applyBulk(service, v, none)).toEqual(service);
    const area = applyBulk(line({ plateId: 'p', billingUnit: 'area' }), v, sheet);
    expect([area.widthMm, area.quantity, area.consumeWhole]).toEqual([500, 1, false]);
    expect(applyBulk(line({ plateId: 'p', billingUnit: 'length', quantity: 7 }), v, { materialUnit: 'length', round }).quantity).toBe(7);
    // Stoksuz m² kalemde adet vardır, fire yoktur.
    const free = applyBulk(line({ adhoc: true, billingUnit: 'area' }), v, none);
    expect([free.widthMm, free.quantity, free.consumeWhole]).toEqual([500, 4, undefined]);
  });

  it('tür birlikte değişince öteki alanlar yeni türe göre yazılır', () => {
    const v = { ...EMPTY_BULK, unit: 'piece' as const, quantity: '3' };
    expect(applyBulk(line({ plateId: 'p', billingUnit: 'area' }), v, sheet)).toMatchObject({ billingUnit: 'piece', quantity: 3 });
    expect(applyBulk(line({}), { ...EMPTY_BULK, unit: 'time' }, sheet).billingUnit).toBeUndefined();
    expect(bulkSkipped([{ it: line({ plateId: 'p', billingUnit: 'area' }), c: sheet }], v)).toEqual([]);
    expect(bulkSkipped([{ it: line({ plateId: 'p', billingUnit: 'area' }), c: sheet }], { ...v, unit: '' })).toEqual([{ field: 'quantity', count: 1 }]);
  });

  it('toplam fiyatlı teklifte fiyat uygulanmaz', () => {
    const v = { ...EMPTY_BULK, price: '5' };
    expect(applyBulk(line({}), v, { ...none, totalOnly: true }).unitPrice).toBe(100);
    expect([bulkEmpty(v), bulkEmpty(v, true), bulkEmpty(EMPTY_BULK)]).toEqual([false, true, true]);
  });

  it('ortak değer', () => {
    expect([commonOf([1, 1]), commonOf([1, 2]), commonOf([undefined])]).toEqual([1, 'mixed', null]);
  });
});
