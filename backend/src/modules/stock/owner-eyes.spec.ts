import { forOwnerEyes, type OwnerMaterialsView } from './owner-materials.service';

describe('malın sahibine gösterilen döküm', () => {
  const row = (p: object) => ({ plateIds: ['a'], name: 'Pleksi', type: 'processing', refId: 'j1', jobName: 'Kafe tabelası', quoteNo: 'TK-9', forCustomer: null, ...p });

  it('başka müşterinin adı, işi ve teklif numarası gitmez (adı boş olsa da); kendi işi kalır', () => {
    const view = { remaining: [], entries: [row({}), row({ forCustomer: 'Gizli Alıcı' }), row({ forCustomer: '' })] } as unknown as OwnerMaterialsView;
    const out = forOwnerEyes(view).entries;
    expect(out[0]).toMatchObject({ jobName: 'Kafe tabelası', quoteNo: 'TK-9', refId: null });
    for (const e of out.slice(1)) expect(e).toMatchObject({ jobName: null, quoteNo: null, forCustomer: null, refId: null, name: 'Pleksi' });
  });
});
