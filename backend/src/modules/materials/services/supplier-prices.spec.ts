import { SupplierPricesService } from './supplier-prices.service';

const row = (supplierId: string, price: number, currency = 'TRY') => ({
  supplierId, supplier: { name: supplierId }, price, currency, unit: 'per_plate', priceUpdatedAt: new Date(),
});

function build(rows: object[]) {
  return new SupplierPricesService(
    { find: async () => rows } as never,
    { findOne: async () => ({}) } as never,
    {} as never,
    {
      baseCurrency: 'TRY',
      toBase: async (n: number, c: string) => {
        if (c === 'TRY') return n;
        if (c === 'USD') return n * 40;
        throw new Error('kur yok');
      },
    } as never,
  );
}

describe('tedarikçi fiyat karşılaştırması', () => {
  it('en ucuz, para birimi çevrilerek seçilir; kuru olmayan sona kalır', async () => {
    const c = await build([row('kursuz', 5, 'XAU'), row('usd', 10, 'USD'), row('tl', 100)]).compare('p');
    expect(c.cheapest?.supplier).toBe('tl');
    expect(c.average?.amount).toBe(250);
  });

  it('0 fiyat (bilinmiyor) en ucuza ve ortalamaya girmez', async () => {
    const c = await build([row('bos', 0), row('tl', 100)]).compare('p');
    expect(c.cheapest?.price).toBe(100);
    expect(c.average?.amount).toBe(100);
  });
});
