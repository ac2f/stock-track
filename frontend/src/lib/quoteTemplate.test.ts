import { describe, expect, it } from 'vitest';
import type { Plate, QuoteItemInput } from '../types';
import { linesFromTemplate, linesToTemplate, withOwners } from './quoteTemplate';

const plate = { id: 'p1', measurementType: 'area', widthMm: 1220, heightMm: 2440 } as unknown as Plate;
const line = (over: object) => ({ lineKind: 'sale', quantity: 1, unitPrice: 100, ...over }) as QuoteItemInput;

describe('teklif şablonu', () => {
  it('stoksuz kalemin ürün türü şablona yazılır ve geri gelir', () => {
    const [saved] = linesToTemplate([{ ...line({ itemName: 'Pleksi', nameAuto: true, widthMm: 1000, heightMm: 2000 }), adhoc: true, adhocTemplateId: 't1', itemDate: '2026-12-01' }]);
    expect(saved).toMatchObject({ templateId: 't1', itemName: 'Pleksi', nameAuto: true });
    expect(saved).not.toHaveProperty('itemDate');
    const { lines } = linesFromTemplate([saved as QuoteItemInput], new Map(), () => undefined);
    expect(lines[0]).toMatchObject({ adhoc: true, adhocTemplateId: 't1', widthMm: 1000 });
  });

  it('stoktaki malzeme sahibiyle gelir; satışta sahibi şablondan değil malzemeden okunur', () => {
    const { lines, missing } = linesFromTemplate([line({ plateId: 'p1' }), line({ plateId: 'p1', lineKind: 'processing' })], new Map([['p1', plate]]), () => 'c1');
    expect(lines[0]).toMatchObject({ plateId: 'p1', adhoc: false, ownerCustomerId: 'c1' });
    expect(lines[1].ownerCustomerId).toBeUndefined();
    expect(missing).toBe(0);
  });

  it('stokta kalmayan malzeme boş gelir (kalem stoksuza dönmez) ve sayılır', () => {
    const { lines, missing } = linesFromTemplate([line({ plateId: 'yok' }), line({ plateId: 'yok2', lineKind: 'processing' })], new Map(), () => undefined);
    expect(lines.map((l) => [l.plateId, l.adhoc, l.freeWork])).toEqual([['', false, false], ['', false, false]]);
    expect(missing).toBe(2);
  });

  it('malzemesiz iş adıyla geri gelir', () => {
    const { lines } = linesFromTemplate([line({ lineKind: 'processing', itemName: 'Tabela' })], new Map(), () => undefined);
    expect(lines[0]).toMatchObject({ freeWork: true, adhoc: false });
  });

  it('malzemenin sahipleri depo seviyelerinden çıkar', () => {
    expect(withOwners(plate, [{ ownerCustomerId: 'c1', quantity: '1.0000' }, { ownerCustomerId: 'c2', quantity: 0 }, { ownerCustomerId: null, quantity: '0' }]))
      .toMatchObject({ quantityInStock: 0, ownerCustomerIds: ['c1'] });
  });
});
