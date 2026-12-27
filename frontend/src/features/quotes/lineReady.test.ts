import { describe, expect, it } from 'vitest';
import { lineReady } from './QuotesPage';

describe('teklif kalemi kaydedilebilir mi', () => {
  it('hizmet satırında malzeme aranmaz', () => {
    expect(lineReady({ lineKind: 'service', serviceTypeId: 'h1', plateId: '' })).toBe(true);
    expect(lineReady({ lineKind: 'service', plateId: '' })).toBe(false);
  });
  it('talepten gelen malzemesiz iş kaydedilir, yeni eklenen malzemesiz iş kaydedilmez', () => {
    expect(lineReady({ lineKind: 'processing', plateId: '', itemName: 'Tabela', freeWork: true })).toBe(true);
    expect(lineReady({ lineKind: 'processing', plateId: '', itemName: 'Tabela' })).toBe(false);
    expect(lineReady({ lineKind: 'processing', plateId: 'p1' })).toBe(true);
    expect(lineReady({ lineKind: 'sale', plateId: '', adhoc: true, itemName: ' ' })).toBe(false);
  });
});
