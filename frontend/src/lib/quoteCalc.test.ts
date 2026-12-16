import { describe, expect, it } from 'vitest';
import { minimumSkipped, quoteLinePreview, sheetRemainder } from './quoteCalc';
import type { Plate, QuoteItemInput } from '../types';

/**
 * Teklif formundaki canlı tutar, sunucunun kayda yazdığı tutarın aynısı olmalı: sunucu ölçüyü (m², metre, saat)
 * 4 haneye yuvarlayıp birim fiyatla çarpar. Gerçek sunucuyla 750 rastgele kalemde karşılaştırıldı; yuvarlanmadan
 * çarpınca 200 kalemin 19'unda 1–3 kuruş fark çıkıyordu.
 */
const item = (x: Partial<QuoteItemInput>) => ({ lineKind: 'processing', quantity: 1, unitPrice: 0, ...x }) as QuoteItemInput;
const plate = (measurementType: string) => ({ id: 'p', measurementType, widthMm: 1220, heightMm: 2440 }) as unknown as Plate;

describe('teklif kalemi tutarı (sunucuyla aynı)', () => {
  it('süre: saat 4 haneye yuvarlanır (5 dk × 933/saat = 0,0833 saat → 77,72)', () => {
    expect(quoteLinePreview(item({ billingUnit: 'time', durationMinutes: 5, unitPrice: 933 }), plate('area')).lineTotal).toBe(77.72);
    expect(quoteLinePreview(item({ billingUnit: 'time', durationMinutes: 61, unitPrice: 500.56 }), plate('piece')).lineTotal).toBe(508.92);
  });
  it('alan: m² 4 haneye yuvarlanır (285 × 916 mm = 0,2611 m² × 359,38 → 93,83)', () => {
    expect(quoteLinePreview(item({ billingUnit: 'area', widthMm: 285, heightMm: 916, unitPrice: 359.38 }), plate('area')).lineTotal).toBe(93.83);
    expect(quoteLinePreview(item({ lineKind: 'sale', quantity: 7, billingUnit: 'area', widthMm: 914, heightMm: 457, unitPrice: 665.67 }), plate('length')).lineTotal).toBe(1946.35);
  });
  it('asgari süre uygulanır', () => {
    const p = quoteLinePreview(item({ billingUnit: 'time', durationMinutes: 5, unitPrice: 600 }), plate('area'), 15);
    expect(p.billedMinutes).toBe(15);
    expect(p.lineTotal).toBe(150);
  });
  it('asgari m² / metre / adet (sunucudaki kuralla aynı)', () => {
    const mins = { minArea: 1, minMeters: 2, minPieces: 5 };
    const a = quoteLinePreview(item({ lineKind: 'sale', widthMm: 400, heightMm: 600, unitPrice: 100 }), plate('area'), mins);
    expect(a).toMatchObject({ measure: 0.24, billedMeasure: 1, lineTotal: 100 });
    // Tabaka adetle fiyatlanabilir: kalemdeki tür plakanınkini ezer.
    const p = quoteLinePreview(item({ lineKind: 'sale', quantity: 2, billingUnit: 'piece', unitPrice: 300 }), plate('area'), mins);
    expect(p).toMatchObject({ billedMeasure: 5, lineTotal: 1500 });
    const l = quoteLinePreview(item({ lineKind: 'sale', quantity: 1.5, billingUnit: 'length', unitPrice: 40 }), undefined, mins);
    expect(l).toMatchObject({ billedMeasure: 2, lineTotal: 80 });
    // Asgari kapalı → gerçek ölçü.
    expect(quoteLinePreview(item({ lineKind: 'sale', widthMm: 400, heightMm: 600, unitPrice: 100 }), plate('area'), {}).lineTotal).toBe(24);
  });
  it('kalem tercihi teklif genelini ezer', () => {
    expect(minimumSkipped(undefined, true)).toBe(true);
    expect(minimumSkipped('apply', true)).toBe(false);
    expect(minimumSkipped('skip', false)).toBe(true);
  });
});

describe('tabakadan yalnız kesilen parça düşülünce kalan (sunucuyla aynı)', () => {
  it('tam en şerit boydan düşer', () => {
    expect(sheetRemainder(1220, 2440, 1220, 800, 1)).toEqual({ widthMm: 1220, heightMm: 1640 });
  });
  it('ikisi de kısmi: daha büyük kalanı bırakan eksen', () => {
    expect(sheetRemainder(1220, 2440, 600, 400, 2)).toEqual({ widthMm: 1220, heightMm: 1640 });
  });
  it('tam tabaka ya da fazlası → tükenir', () => {
    expect(sheetRemainder(1220, 2440, 1220, 2440, 1)).toBeNull();
    expect(sheetRemainder(1220, 2440, null, null, 1)).toBeNull();
  });
});
