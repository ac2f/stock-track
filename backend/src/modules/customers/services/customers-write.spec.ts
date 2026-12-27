import { definedFields } from '../../../common/utils/defined-fields.util';
import { LedgerSourceType } from '../../../common/enums/ledger-source-type.enum';
import { ShopContext } from '../../../common/shop/shop-context';
import { PlatesService } from '../../materials/services/plates.service';
import { CustomersService } from './customers.service';

/**
 * Adres düzeltilirken aynı anda hareket yazılınca okunan satırın tamamı geri kaydediliyor, bakiye eski değerine
 * dönüyordu (canlı: 25 carinin 4'ünde bakiye defterden ayrıldı). Aynı kalıp stok adedinde de vardı.
 */
describe('kayıt düzenleme yalnız gelen alanları yazar', () => {
  it('definedFields: undefined atılır, null ve 0 kalır', () => {
    expect(definedFields({ a: undefined, b: null, c: 0 })).toEqual({ b: null, c: 0 });
  });

  it('cari: bakiye yazılmaz, telefonun arama hâli güncellenir', async () => {
    const update = jest.fn(async () => undefined);
    const repo = { findOne: async () => ({ id: 'c', currentBalance: 100, phone: '1' }), update, save: jest.fn() };
    const service = new CustomersService(repo as never, {} as never, {} as never, {} as never, {} as never);
    await service.update('c', { address: 'x', phone: '0555 111 22 33', companyName: undefined });
    expect(repo.save).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith('c', { address: 'x', phone: '0555 111 22 33', phoneNormalized: expect.stringContaining('5551112233') });
  });

  it('stok kalemi: adet yazılmaz', async () => {
    const update = jest.fn(async (..._a: unknown[]) => undefined);
    const service = Object.create(PlatesService.prototype) as PlatesService;
    Object.assign(service, { platesRepo: { update, save: jest.fn() }, assertRemainingWithinSheet: jest.fn() });
    jest.spyOn(service, 'findOne').mockResolvedValue({ id: 'p', quantityInStock: 5, attributes: { a: 1 }, widthMm: 10, heightMm: 10 } as never);
    await service.update('p', { brand: 'X', attributes: { b: 2 } } as never);
    expect(update.mock.calls).toEqual([['p', { brand: 'X', attributes: { a: 1, b: 2 } }]]);
  });
});

describe('eksi açılış bakiyesi', () => {
  it('müşteri alacaklı başlar; grup ve özel indirim kaydedilir', async () => {
    const created: Record<string, unknown>[] = [];
    const manager = {
      create: (_e: unknown, v: Record<string, unknown>) => (created.push(v), v),
      save: async (v: object) => ({ ...v, id: 'c' }),
      findOneOrFail: async () => ({}),
    };
    const applyCredit = jest.fn(async () => -500);
    const applyDebit = jest.fn();
    const ds = { transaction: (cb: (m: unknown) => unknown) => cb(manager) };
    const service = new CustomersService({} as never, {} as never, { applyCredit, applyDebit } as never, {} as never, ds as never);
    await ShopContext.run({}, () => service.create({ name: 'A', openingBalance: -500, segment: 'dealer', discountPercent: 7 }));
    expect(applyDebit).not.toHaveBeenCalled();
    expect(applyCredit).toHaveBeenCalledWith(manager, expect.objectContaining({ amount: 500, sourceType: LedgerSourceType.OPENING }));
    expect(created[0]).toMatchObject({ segment: 'dealer', discountPercent: 7 });
  });
});
