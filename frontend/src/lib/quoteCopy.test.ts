import { describe, expect, it } from 'vitest';
import type { ServiceCatalog } from '../api/services.api';
import type { Plate, QuoteItemInput } from '../types';
import { copyQuoteLines, unitFits, withoutSizeSuffix } from './quoteCopy';

const plate = { id: 'p1', measurementType: 'area' } as unknown as Plate;
const catalog = { groups: [{ types: [{ id: 's1', tiers: [{ id: 't1' }] }] }], bundles: [] } as unknown as ServiceCatalog;
const line = (over: object) => ({ lineKind: 'sale', quantity: 2, unitPrice: 100, itemDate: '2026-01-05', ...over }) as QuoteItemInput & { ownerCustomerId?: string };
const copy = (l: ReturnType<typeof line>, owner?: string) => copyQuoteLines([l], [{ displayName: 'Eski ad' }], new Map([['p1', plate]]), () => owner, catalog)[0];

describe('teklif kopyalama', () => {
  it('ölçü, adet ve fiyat kalır; kalem tarihi gelmez', () => {
    expect(copy(line({ plateId: 'p1', widthMm: 500, heightMm: 700 }))).toMatchObject({
      plateId: 'p1', quantity: 2, unitPrice: 100, widthMm: 500, heightMm: 700, itemDate: undefined, copied: { name: 'Eski ad', missing: false },
    });
  });

  it('stokta kalmayan malzemenin yeri boş gelir, eski adı ve fiyatı durur', () => {
    expect(copy(line({ plateId: 'yok', widthMm: 500 }))).toMatchObject({ plateId: '', unitPrice: 100, widthMm: 500, copied: { name: 'Eski ad', missing: true } });
  });

  it('malzemenin sahibi eski tekliften değil bugünkü stoktan gelir', () => {
    const old = line({ plateId: 'p1', stockSource: 'consignment_tracked', commissionPercent: 10, ownerCustomerId: 'c1' });
    expect(copy(old, 'c2')).toMatchObject({ ownerCustomerId: 'c2', commissionPercent: 10 });
    expect(copy(old)).toMatchObject({ ownerCustomerId: undefined, stockSource: 'business', commissionPercent: undefined });
  });

  it('katalogdan kalkan hizmet yeniden seçilir, kalkan kademe temizlenir', () => {
    expect(copy(line({ lineKind: 'service', serviceTypeId: 's1', serviceTierId: 't1' }))).toMatchObject({ serviceTypeId: 's1', serviceTierId: 't1' });
    expect(copy(line({ lineKind: 'service', serviceTypeId: 's1', serviceTierId: 'yok' }))).toMatchObject({ serviceTypeId: 's1', serviceTierId: undefined });
    expect(copy(line({ lineKind: 'service', serviceTypeId: 'yok' }))).toMatchObject({ serviceTypeId: undefined, copied: { missing: true } });
  });

  it('seçilen malzeme kalemin birimine uyuyor mu', () => {
    expect([unitFits(undefined, 'length'), unitFits('area', 'area'), unitFits('piece', 'area'), unitFits('area', 'length')]).toEqual([true, true, true, false]);
  });

  it('ada eklenmiş eski ebat ayrılır, başka parantez kalır', () => {
    expect(withoutSizeSuffix('Pleksi (1000×2000 mm)', 1000, 2000)).toBe('Pleksi');
    expect(withoutSizeSuffix('Pleksi (mat)', 1000, 2000)).toBe('Pleksi (mat)');
  });
});
