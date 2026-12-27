import 'reflect-metadata';
import { PurchasesService } from '../purchases/purchases.service';
import { SalesService } from '../sales/sales.service';

/**
 * Malzemenin adı türünden üretilir ("Alüminyum Kompozit 300×300"). Tür yüklenmeyince satış ve alım
 * listesinde ad türsüz, markasız malzemede "—[—] —x300.00x300.00" görünüyordu.
 */
describe('listede malzemenin türü yüklenir', () => {
  const seen: { relations?: { items?: { plate?: unknown } } }[] = [];
  const repo = {
    findAndCount: async (o: never) => {
      seen.push(o);
      return [[], 0];
    },
  };
  const plate = { template: { category: true, defaultSize: true } };

  it.each([
    ['satış', SalesService.prototype.findAll, 'salesRepo'],
    ['alım', PurchasesService.prototype.findAll, 'ordersRepo'],
  ] as const)('%s listesi', async (_ad, findAll, key) => {
    seen.length = 0;
    const self = { [key]: repo, attachInterShop: async () => undefined };
    await (findAll as (this: unknown, q: unknown) => Promise<unknown>).call(self, { page: 1, limit: 20, skip: 0 });
    expect(seen[0].relations?.items?.plate).toEqual(plate);
  });
});
