import 'reflect-metadata';
import { FindOperator } from 'typeorm';
import { ShopContext } from '../../common/shop/shop-context';
import { MorningSummaryService } from './morning-summary.service';

/** Son parçası kullanılıp stoktan kalkan tabakanın işi özette "Hizmet" görünüyordu: malzemesi yüklenmiyordu. */
describe('Sabah özeti kayıtları', () => {
  it('stoktan kalkmış malzeme de yüklenir, silinmiş iş yüklenmez', async () => {
    let opts: { withDeleted?: boolean; where?: { deletedAt?: unknown } } = {};
    const none = { find: async () => [], query: async () => [] };
    const jobs = { find: async (o: never) => ((opts = o), []) };
    const service = new MorningSummaryService(
      jobs as never, none as never, none as never, none as never,
      { getBusiness: async () => ({ name: 'X' }) } as never,
      {} as never, {} as never, { get: () => true } as never,
      { query: async () => [] } as never,
      { dues: async () => [] } as never,
      { loads: async () => [] } as never,
      { shopPrefs: async () => ({ main: 'TRY' }) } as never,
    );
    await ShopContext.forShop('11111111-1111-4111-8111-111111111111', () => service.build());
    expect(opts.withDeleted).toBe(true);
    expect((opts.where?.deletedAt as FindOperator<unknown>)?.type).toBe('isNull');
  });

  it('gereken malzeme stoktan düşecek miktardır', async () => {
    const job = (id: string, plateId: string, e: object) => ({ id, plateId, warehouseId: 'w', quantity: '1.00', billingUnit: 'area', ...e });
    const jobs = [
      job('1', 'levha', { quantity: 10, widthMm: 100, heightMm: 100 }),
      job('2', 'kucuk', { widthMm: 800, heightMm: 800 }),
      job('3', 'serit', { quantity: 4, lengthM: '2.5', billingUnit: 'length' }),
      job('4', 'satilan', { widthMm: 500, heightMm: 500 }), // aynı teklifte satıldı, tabaka stoktan kalktı
      job('5', 'deposuz', { warehouseId: null }), // stoktan düşmeyecek
    ];
    const plate = (id: string, measurementType: string, w = 0, h = 0) => ({ id, name: id, measurementType, widthMm: w, heightMm: h });
    const plates = [plate('levha', 'area', 2000, 1000), plate('kucuk', 'area', 300, 300), plate('serit', 'length'), plate('satilan', 'area')];
    const service = new MorningSummaryService(
      { find: async () => jobs } as never,
      { find: async () => plates, query: async () => [] } as never,
      { find: async () => [['levha', 1], ['kucuk', 1], ['serit', 6]].map(([plateId, quantity]) => ({ plateId, quantity })) } as never,
      { find: async () => [] } as never,
      { getBusiness: async () => ({ name: 'X' }) } as never,
      {} as never, {} as never, { get: () => true } as never,
      { query: async (sql: string) => (sql.includes('sale_items') ? [{ id: '4' }] : []) } as never,
      { dues: async () => [] } as never,
      { loads: async () => [] } as never,
      { shopPrefs: async () => ({ main: 'TRY' }) } as never,
    );
    const text = await ShopContext.forShop('11111111-1111-4111-8111-111111111111', () => service.build());
    const needs = text.split('Gereken plakalar\n')[1].split('\n\n')[0].split('\n');
    expect(needs).toEqual([
      '• serit — 10 m gerekli, stokta 6 m ⚠️ 4 m eksik',
      '• kucuk 300x300 — tabaka stokta, kesilecek ölçü sığmıyor ⚠️',
      '• levha 2000x1000 — tabaka stokta',
    ]);
  });
});
