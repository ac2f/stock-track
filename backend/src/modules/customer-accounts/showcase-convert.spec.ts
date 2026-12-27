import { NotFoundException } from '@nestjs/common';
import { ShopContext } from '../../common/shop/shop-context';
import { ShopCustomerRequestsService } from './services/shop-customer-requests.service';

/** Vitrinden gelen istek teklife çevrilince seçilen hizmet, ölçü ve miktar hizmet satırına dolar. */
describe('vitrin isteği → teklif taslağı', () => {
  const pick = { typeId: 't1', typeName: 'Kutu harf', measureLabel: 'Harf boyu (cm)', measure: 20, quantity: 12, unit: 'piece', estimate: 300, currency: 'TRY' };
  const base = {
    id: 'r1', shopId: 's1', status: 'seen', source: 'showcase', title: 'Kutu harf', quantity: 12, contactName: 'Ayşe', contactPhone: '0532', contactEmail: '',
    description: 'Harf boyu (cm): 20\nMiktar: 12 adet\nNot: Kırmızı\nNot: ikinci satır',
  };
  type Resolve = () => Promise<{ type: object; tier: { id: string; price: number; currency: string } | null }>;
  async function convert(req: object, resolve: Resolve, rate: (n: number) => Promise<{ amount: number }> = async (amount) => ({ amount })) {
    const repo = { findOne: async () => ({ ...base, ...req }), update: jest.fn() };
    const ds = { getRepository: () => repo, query: async (sql: string) => (/RETURNING/.test(sql) ? [[{ id: 'r1' }], 1] : []) };
    const customers = { create: jest.fn(async () => ({ id: 'c1' })), findOne: jest.fn() };
    const quotes = { create: jest.fn(async (_dto: { items: Record<string, unknown>[]; currency?: string }, _u: string) => ({ id: 'q1', quoteNo: 'T-1' })) };
    const services = { resolveLine: jest.fn(resolve) };
    const currency = { baseCurrency: 'TRY', convert: jest.fn(rate) };
    const svc = new ShopCustomerRequestsService(ds as never, customers as never, quotes as never, services as never, currency as never);
    await ShopContext.forShop('11111111-1111-4111-8111-111111111111', () => svc.convert('r1', 'u1'));
    return { item: quotes.create.mock.calls[0][0].items[0], services, currency };
  }
  const type = { id: 't1', name: 'Kutu harf' };

  it('hizmet, ölçü, miktar ve bugünkü fiyat dolu gelir; satırda yalnız kişinin notu kalır', async () => {
    const { item, services } = await convert({ showcasePick: pick }, async () => ({ type, tier: { id: 'k2', price: 27.5, currency: 'TRY' } }));
    expect(services.resolveLine).toHaveBeenCalledWith('t1', null, 20);
    expect(item).toEqual({ lineKind: 'service', serviceTypeId: 't1', serviceTierId: 'k2', measureValue: 20, quantity: 12, unitPrice: 27.5, description: 'Kırmızı\nNot: ikinci satır' });
  });

  it('m² gibi küsuratlı miktar korunur; not yoksa açıklama boştur', async () => {
    const { item } = await convert(
      { showcasePick: { ...pick, measureLabel: null, measure: null, quantity: 2.5, unit: 'area' }, quantity: 1, description: 'Miktar: 2,5 m²' },
      async () => ({ type, tier: { id: 'k1', price: 100, currency: 'TRY' } }));
    expect(item).toMatchObject({ quantity: 2.5, unitPrice: 100 });
    expect(item.description).toBeUndefined();
  });

  it('ölçüsü yazılmamış ya da kademesi olmayan istekte fiyat uydurulmaz', async () => {
    const bos = await convert({ showcasePick: { ...pick, measure: null } }, async () => ({ type, tier: { id: 'k1', price: 20, currency: 'TRY' } }));
    expect(bos.item).toMatchObject({ unitPrice: 0, itemName: 'Kutu harf', quantity: 12 });
    expect(bos.item.serviceTierId).toBeUndefined();
    const yok = await convert({ showcasePick: { ...pick, measure: 900 } }, async () => ({ type, tier: null }));
    expect(yok.item).toMatchObject({ unitPrice: 0, measureValue: 900 });
  });

  it('dövizli kademe teklifin para birimine çevrilir; kur yoksa fiyat boş kalır', async () => {
    const usd: Resolve = async () => ({ type, tier: { id: 'k2', price: 2, currency: 'USD' } });
    expect((await convert({ showcasePick: pick }, usd, async () => ({ amount: 70 }))).item).toMatchObject({ unitPrice: 70 });
    expect((await convert({ showcasePick: pick }, usd, async () => { throw new Error('kur yok'); })).item).toMatchObject({ unitPrice: 0, serviceTierId: 'k2' });
  });

  it('hizmet sonradan silindiyse ya da talep müşteri hesabından geldiyse eskisi gibi serbest satır açılır', async () => {
    const silinmis = await convert({ showcasePick: pick }, async () => { throw new NotFoundException(); });
    expect(silinmis.item).toMatchObject({ lineKind: 'processing', itemName: 'Kutu harf', unitPrice: 0, quantity: 12, description: base.description });
    const hesap = await convert({ source: 'account', showcasePick: null }, async () => ({ type, tier: null }));
    expect(hesap.item).toMatchObject({ lineKind: 'processing' });
    expect(hesap.services.resolveLine).not.toHaveBeenCalled();
  });
});
