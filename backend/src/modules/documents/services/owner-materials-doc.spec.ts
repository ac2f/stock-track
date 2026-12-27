import type { OwnerMaterialsView } from '../../stock/owner-materials.service';
import { ownerMaterialsDoc } from './owner-materials-doc';

const entry = (p: Partial<OwnerMaterialsView['entries'][number]>): OwnerMaterialsView['entries'][number] => ({
  plateIds: ['a'], name: 'Pleksi', at: new Date('2026-12-27T22:30:00Z'), day: null, type: 'processing', refType: 'processing_job', refId: 'j', isSheet: true,
  unit: 'adet', quantity: 0, cutWidthMm: 0, cutHeightMm: 1525, leftQuantity: 1, leftWidthMm: 2050, leftHeightMm: 1525,
  label: 'İşte kullanıldı', jobName: 'Pleksi 2050×1525 mm', quoteNo: 'TK-7', forCustomer: null, ...p,
});
const doc = (view: OwnerMaterialsView) => ownerMaterialsDoc({ name: 'Atölye' } as never, { name: 'Ayşe' }, view, new Date('2026-12-28T09:00:00Z'));

describe('malzeme dökümü belgesi', () => {
  it('eskiden yeniye, Türkiye günüyle; kalan ve düşen yazılı, tutar yok', () => {
    const d = doc({
      remaining: [
        { plateIds: ['a', 'b'], name: 'Pleksi', isSheet: true, unit: 'adet', widthMm: 2050, heightMm: 3050, quantity: 2 },
        { plateIds: ['c'], name: 'Şerit', isSheet: false, unit: 'm', widthMm: 0, heightMm: 0, quantity: 7.5 },
      ],
      entries: [
        entry({}),
        entry({ type: 'initial', label: 'Geldi', jobName: null, quoteNo: null, day: '2026-12-10', quantity: 5, cutHeightMm: 0, leftQuantity: 5, leftHeightMm: 3050 }),
      ],
    });
    expect(d.sections[0].rows).toEqual([['Pleksi', '2 tabaka', '2050×3050 mm'], ['Şerit', '7,5 m', '']]);
    expect(d.sections[1].rows).toEqual([
      ['10.12.2026', 'Geldi · Pleksi', '+5 tabaka', '2050×3050 mm'],
      ['28.12.2026', 'İşte kullanıldı · Pleksi 2050×1525 mm · TK-7', 'boydan 1525 mm', '2050×1525 mm'],
    ]);
    expect(JSON.stringify(d)).not.toMatch(/₺|TRY|fire/i);
  });

  it('malı alan ya da işi yaptıran başka müşteri belgede görünmez', () => {
    const d = doc({ remaining: [], entries: [entry({ type: 'sale', label: 'Satıldı', jobName: 'Gizli Alıcı tabelası', forCustomer: 'Gizli Alıcı', quoteNo: 'TK-9', quantity: -1, leftQuantity: 0 })] });
    expect(JSON.stringify(d)).not.toMatch(/Gizli Alıcı|TK-9/);
    expect(d.sections[1].rows[0]).toEqual(['28.12.2026', 'Satıldı · Pleksi', 'boydan 1525 mm', 'bitti']);
  });
});
