import { describe, expect, it } from 'vitest';
import type { OwnerEntry } from '../api/stock.api';
import { amountText, entriesOf, leftText, stockText } from './ownerMaterials';

const e = (p: Partial<OwnerEntry>): OwnerEntry => ({
  plateIds: ['a'], name: 'Pleksi', at: '2026-01-01T09:00:00Z', day: null, type: 'processing', label: 'İşte kullanıldı', refId: 'j', isSheet: true, unit: 'adet',
  quantity: 0, cutWidthMm: 0, cutHeightMm: 0, leftQuantity: 1, leftWidthMm: 2050, leftHeightMm: 1525, jobName: null, quoteNo: null, forCustomer: null, ...p,
});

describe('müşteri malı yazıları', () => {
  it('tabaka: kesim, tükenme, geliş', () => {
    expect(amountText(e({ cutHeightMm: 1525 }))).toBe('boydan 1525 mm');
    expect(leftText(e({}))).toBe('kalan: 2050×1525 mm');
    const bitti = e({ quantity: -1, cutHeightMm: 3050, leftQuantity: 0 });
    expect(amountText(bitti)).toBe('boydan 3050 mm');
    expect(leftText(bitti)).toBe('kalan: bitti');
    expect(amountText(e({ quantity: 5 }))).toBe('+5 tabaka');
    expect(leftText(e({ quantity: 5, leftHeightMm: 3050 }))).toBe('2050×3050 mm');
    expect(stockText({ isSheet: true, quantity: 2, unit: 'adet', widthMm: 2050, heightMm: 3050 })).toBe('2 tabaka · 2050×3050 mm');
  });
  it('adet ve metre', () => {
    expect(amountText(e({ isSheet: false, unit: 'm', quantity: -2.5 }))).toBe('−2,5 m');
    expect(leftText(e({ isSheet: false, unit: 'm', leftQuantity: 7.5 }))).toBe('kalan: 7,5 m');
  });
  it('mala dokununca yalnız onun hareketleri; birlikte gelen tabakanın gelişi de', () => {
    const rows = [e({ plateIds: ['a'] }), e({ plateIds: ['a', 'b'], quantity: 2 }), e({ plateIds: ['c'] })];
    expect(entriesOf(rows, ['b'])).toEqual([rows[1]]);
    expect(entriesOf(rows, null)).toHaveLength(3);
  });
});
