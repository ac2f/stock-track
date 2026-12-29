import { describe, expect, it } from 'vitest';
import { byDay, historyAmount, historyLink } from './historyText';

const row = { kind: 'cut' as const, quantity: 2, unit: 'adet', widthMm: null, heightMm: null, lengthM: null };

describe('stok geçmişi yazıları', () => {
  it('ölçü ve miktar', () => {
    expect(historyAmount({ ...row, widthMm: 1000, heightMm: 600 })).toBe('1.000×600 mm · 2 adet');
    expect(historyAmount({ ...row, kind: 'in', quantity: 12, widthMm: 2050, heightMm: 3050 })).toBe('2.050×3.050 mm · 12 tabaka');
    expect(historyAmount({ ...row, lengthM: 2.5 })).toBe('2,5 m · 2 adet');
    expect(historyAmount({ ...row, kind: 'other', quantity: -4, unit: 'metre' })).toBe('-4 metre');
  });

  it('teklif, iş, alım; yetki yoksa bağlantı yok', () => {
    const ref = { kind: 'cut' as const, quoteNo: null, refType: 'processing_job', refId: 'j1', day: '2026-12-28', customer: 'Ali' };
    const all = () => true;
    expect(historyLink({ ...ref, quoteNo: 'TKF-1' }, all)).toBe('/quotes?q=TKF-1');
    expect(historyLink({ ...ref, quoteNo: 'TKF-1' }, (m) => m !== 'quotes')).toBe('/is/j1');
    expect(historyLink({ ...ref, refType: 'purchase' }, all)).toBe('/purchases?day=2026-12-28');
    expect(historyLink({ ...ref, kind: 'sold', refType: 'sale' }, all)).toBe('/customers?q=Ali');
    expect(historyLink(ref, () => false)).toBeNull();
  });

  it('güne göre böler', () => {
    expect(byDay([{ day: 'b' }, { day: 'b' }, { day: 'a' }]).map((g) => [g.day, g.rows.length])).toEqual([['b', 2], ['a', 1]]);
  });
});
