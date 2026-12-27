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
    );
    await ShopContext.forShop('11111111-1111-4111-8111-111111111111', () => service.build());
    expect(opts.withDeleted).toBe(true);
    expect((opts.where?.deletedAt as FindOperator<unknown>)?.type).toBe('isNull');
  });
});
