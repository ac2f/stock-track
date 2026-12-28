import type { DataSource } from 'typeorm';
import { ShopContext } from './shop-context';
import { stockTransaction } from './stock-transaction';

const S1 = '11111111-1111-4111-8111-111111111111';

describe('stok işlemi', () => {
  const build = () => {
    const log: string[] = [];
    let open = 0;
    const ds = {
      transaction: async (fn: (m: unknown) => Promise<unknown>) => {
        log.push(`aç ${++open}`);
        try {
          return await fn({ query: async (_: string, p: string[]) => void log.push(p[0]) });
        } finally {
          open--;
        }
      },
    } as unknown as DataSource;
    return { ds, log };
  };
  const work = () => new Promise<void>((r) => setTimeout(r, 2));

  it('aynı işletmede ikinci işlem, ilki bitmeden bağlantı açmaz', async () => {
    const { ds, log } = build();
    await ShopContext.forShop(S1, () => Promise.all([stockTransaction(ds, work), stockTransaction(ds, work)]));
    expect(log).toEqual(['aç 1', `shop-stock:${S1}`, 'aç 1', `shop-stock:${S1}`]);
  });

  it('iki işletmeli işlemlerde kilit sırası yönden bağımsızdır', async () => {
    const { ds, log } = build();
    await Promise.all([stockTransaction(ds, work, 'b', 'a'), stockTransaction(ds, work, 'a', 'b')]);
    expect(log).toEqual(['aç 1', 'shop-stock:a', 'shop-stock:b', 'aç 1', 'shop-stock:a', 'shop-stock:b']);
  });
});
