import { describe, expect, it } from 'vitest';
import type { QuoteItem } from '../types';
import { acceptedVersion, lineSize, quoteDiff, type QuoteState } from './quoteDiff';

const item = (name: string, over: object = {}) =>
  ({ lineKind: 'sale', displayName: name, quantity: '1.00', billingUnit: 'piece', unitPrice: '1000.00', lineTotal: '1000.00', ...over }) as unknown as QuoteItem;
const state = (items: QuoteItem[], over: Partial<QuoteState> = {}): QuoteState => ({
  total: items.reduce((s, i) => s + Number(i.lineTotal), 0), currency: 'TRY', items, note: null, validUntil: null, discountAmount: 0, vatTotal: 0, buyerCustomerId: 'c', ...over,
});
const diff = (a: QuoteState, b: QuoteState) => quoteDiff(a, b).map((x) => x.replace(/\u00a0/g, ' '));

describe('iki hâl arasındaki fark', () => {
  it('çıkarılan kalem ve toplam', () => {
    expect(diff(state([item('Tabela'), item('Montaj')]), state([item('Tabela')]))).toEqual(['Montaj çıkarıldı', 'Toplam ₺2.000,00 → ₺1.000,00']);
  });

  it('eklenen kalem', () => {
    expect(diff(state([item('Tabela')]), state([item('Tabela'), item('Montaj')]))[0]).toBe('Montaj eklendi');
  });

  it('adet, ölçü ve fiyat değişikliği aynı kalemde yazar', () => {
    const a = item('Tabela', { billingUnit: 'area', widthMm: '2000.00', heightMm: '1000.00' });
    const b = item('Tabela', { billingUnit: 'area', widthMm: 1500, heightMm: 1000, quantity: 2, unitPrice: 900 });
    expect(diff(state([a]), state([b]))).toEqual(['Tabela: 2000×1000 mm → 2 × 1500×1000 mm, birim ₺1.000,00 → ₺900,00']);
  });

  it('adı değişen tek kalem "yerine" diye yazar', () => {
    expect(diff(state([item('Işıklı tabela'), item('Montaj')]), state([item('Işıksız tabela', { unitPrice: 800 }), item('Montaj')]))[0]).toBe(
      'Işıklı tabela yerine Işıksız tabela, birim ₺1.000,00 → ₺800,00',
    );
  });

  it('aynı adlı kalemlerden yalnız değişeni yazar', () => {
    const lines = [item('Harf', { quantity: 1 }), item('Harf', { quantity: 5 })];
    expect(diff(state(lines), state([item('Harf', { quantity: 5 }), item('Harf', { quantity: 3 })]))).toEqual(['Harf: 1 adet → 3 adet']);
  });

  it('toplam fiyatlı teklifte kalem fiyatı fark sayılmaz, yalnız toplam yazar', () => {
    const a = state([item('A', { unitPrice: 600 }), item('B', { unitPrice: 400 })], { total: 1000, totalOnly: true });
    const b = state([item('A', { unitPrice: 700 }), item('B', { unitPrice: 500 })], { total: 1200, totalOnly: true });
    expect(diff(a, b)).toEqual(['Toplam ₺1.000,00 → ₺1.200,00']);
    expect(diff({ ...a, totalOnly: false }, a)).toEqual(['Kalem fiyatları yerine toplam fiyat']);
  });

  it('kalem sırası ve sayının yazılışı fark sayılmaz', () => {
    expect(diff(state([item('A'), item('B')]), state([item('B', { unitPrice: 1000 }), item('A', { quantity: 1 })]))).toEqual([]);
  });

  it('indirim, KDV, geçerlilik, not, müşteri ve para birimi', () => {
    const a = state([item('A')]);
    const b = state([item('A')], { discountAmount: '100.00', total: 900, vatTotal: 180, validUntil: '2027-01-05T00:00:00Z', note: 'yeni', buyerCustomerId: 'd', currency: 'USD' });
    expect(diff(a, b)).toEqual(['Müşteri değişti', 'İndirim ₺0,00 → $100,00', 'KDV ₺0,00 → $180,00', 'Geçerlilik yok → 05.01.2027', 'Not değişti', 'Toplam ₺1.000,00 → $900,00']);
  });

  it('stok kaleminin adı sonradan değiştiyse teklif değişmiş sayılmaz', () => {
    expect(diff(state([item('Pleksi', { plateId: 'p' })]), state([item('Pleksi 3 mm', { plateId: 'p' })]))).toEqual([]);
  });

  it('kalemin açıklaması değişince yazar', () => {
    expect(diff(state([item('A', { description: 'mat' })]), state([item('A', { description: 'parlak' })]))).toEqual(['A: açıklama değişti']);
  });
});

describe('onaylanan hâl', () => {
  const at = '2026-12-28T10:00:00Z';
  it('fiyatı sonradan düzeltilen teklifte onaylanan, düzeltmeden önceki hâldir', () => {
    expect(acceptedVersion(4, at, true, [{ version: 3, acceptedAt: at }, { version: 2, acceptedAt: at }, { version: 1, acceptedAt: null }])).toBe(2);
  });
  it('değiştirilmemiş onaylı teklifte şimdiki hâldir', () => {
    expect(acceptedVersion(2, at, true, [{ version: 1, acceptedAt: null }])).toBe(2);
  });
  it('onayı geri alınmış ya da onaylanmamış teklifte yoktur', () => {
    expect(acceptedVersion(2, at, false, [{ version: 1, acceptedAt: at }])).toBeNull();
    expect(acceptedVersion(1, null, false, [])).toBeNull();
  });
});

it('ölçü yazısı', () => {
  expect(lineSize(item('x', { billingUnit: 'length', lengthMeters: '2.5000', quantity: 3 }))).toBe('3 × 2,5 m');
});
