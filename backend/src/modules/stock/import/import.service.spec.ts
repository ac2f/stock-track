import { BadRequestException } from '@nestjs/common';
import { ShopContext } from '../../../common/shop/shop-context';
import { Customer } from '../../customers/entities/customer.entity';
import { ImportService } from './import.service';

const SHOP = '11111111-1111-4111-8111-111111111111';
const file = (text: string) => ({ buffer: Buffer.from(text, 'utf8'), originalname: 'x.csv' });

function setup(existing: Partial<Customer>[] = [], limits?: { assertCanAdd: jest.Mock }) {
  const written: { op: string; entity: unknown; data: unknown }[] = [];
  const manager = {
    query: jest.fn(async () => []),
    find: jest.fn(async () => existing),
    create: (_e: unknown, x: unknown) => ({ ...(x as object) }),
    save: jest.fn(async (x: unknown) => {
      written.push({ op: 'save', entity: null, data: x });
      return x;
    }),
    update: jest.fn(async (entity: unknown, _w: unknown, data: unknown) => {
      written.push({ op: 'update', entity, data });
    }),
  };
  const dataSource = {
    manager,
    transaction: jest.fn(async (cb: (m: unknown) => unknown) => cb(manager)),
  };
  const audit = { record: jest.fn(async () => undefined) };
  const service = new ImportService(dataSource as never, {} as never, audit as never, { categoryRequired: async () => false } as never, limits as never);
  return { service, dataSource, written, audit };
}

const run = <T>(fn: () => Promise<T>) => ShopContext.forShop(SHOP, fn);

describe('toplu içe aktarma (cari)', () => {
  it('satırda telefon yoksa, telefonu kayıtlı aynı adlı cari ikinci kez açılmaz', async () => {
    const { service } = setup([{ id: 'e1', name: 'Ali Yılmaz', phone: '0532 111 22 33' }]);
    const p = await run(() => service.preview('customers', file('Ad;Telefon\nali  yılmaz;\nVeli;0555 000 00 01\nVeli;'), 'skip'));
    expect(p.rows.map((r) => r.status)).toEqual(['skip', 'new', 'skip']);
  });

  it('önizleme: yeni, yinelenen (telefon/vergi no/ad) ve hatalı satırları ayırır', async () => {
    const { service, written } = setup([
      { id: 'e1', name: 'Eski Ali', phone: '0532 111 22 33' },
      { id: 'e2', name: 'Vergili', taxNumber: '1234567890' },
      { id: 'e3', name: 'Salt Ad' },
    ]);
    const csv = [
      'Ad;Telefon;Vergi No',
      'Yeni Kişi;0555 000 00 01;', // yeni
      'Başka Ad;+90 532 111 22 33;', // telefon eşleşir
      'Başka Firma;;1234567890', // vergi no eşleşir
      'salt ad;;', // ad eşleşir (satırda telefon/vergi yok)
      'Yeni Kişi;05550000001;', // dosyada yinelenen
      ';;', // boş satır atlanır
      'Hatalı;;12', // vergi no hatalı
    ].join('\n');
    const p = await run(() => service.preview('customers', file(csv), 'skip'));
    expect(p.counts).toEqual({ new: 1, update: 0, skip: 4, error: 1 });
    expect(p.rows.map((r) => r.status)).toEqual(['new', 'skip', 'skip', 'skip', 'skip', 'error']);
    expect(written).toHaveLength(0); // önizleme hiçbir şey yazmaz
  });

  it('güncelle kipinde mevcut kaydı yalnız dolu alanlarla günceller', async () => {
    const { service, written } = setup([{ id: 'e1', name: 'Ali', phone: '0532 111 22 33' }]);
    const csv = 'Ad;Telefon;Adres\nAli Yılmaz;0532 111 22 33;Sanayi\n';
    const r = await run(() => service.apply('customers', file(csv), 'update'));
    expect(r).toEqual({ created: 0, updated: 1, skipped: 0 });
    expect(written[0].op).toBe('update');
    expect(written[0].data).toMatchObject({ address: 'Sanayi', phone: '0532 111 22 33' });
    expect(written[0].data).not.toHaveProperty('name');
  });

  it('hatalı satır varsa uygulama hiçbir şey yazmaz (transaction açılmaz)', async () => {
    const { service, dataSource, written } = setup();
    const csv = 'Ad;E-posta\nGeçerli;a@b.co\nHatalı;yanlis\n';
    await expect(run(() => service.apply('customers', file(csv), 'skip'))).rejects.toThrow(BadRequestException);
    expect(dataSource.transaction).not.toHaveBeenCalled();
    expect(written).toHaveLength(0);
  });

  it('transaction ortasında hata olursa hata yayılır (geri alma transaction sınırına bırakılır)', async () => {
    const { service, dataSource } = setup();
    dataSource.transaction.mockImplementationOnce(async (cb: (m: unknown) => unknown) => {
      const m = {
        query: async () => [],
        create: (_e: unknown, x: unknown) => x,
        save: jest.fn().mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('db')),
      };
      return cb(m);
    });
    await expect(run(() => service.apply('customers', file('Ad\nA\nB\n'), 'skip'))).rejects.toThrow('db');
  });

  it('limit kancası yalnız YENİ kayıt sayısıyla çağrılır; aşılırsa hiçbir şey yazılmaz', async () => {
    const limits = { assertCanAdd: jest.fn().mockRejectedValue(new BadRequestException('Limit aşıldı')) };
    const { service, dataSource } = setup([{ id: 'e1', name: 'Var', phone: '0532 111 22 33' }], limits);
    const csv = 'Ad;Telefon\nYeni1;0555 000 00 01\nYeni2;0555 000 00 02\nVar;0532 111 22 33\n';
    await expect(run(() => service.apply('customers', file(csv), 'skip'))).rejects.toThrow('Limit aşıldı');
    expect(limits.assertCanAdd).toHaveBeenCalledWith(SHOP, 'customers', 2);
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('limit, yazma işleminin İÇİNDE (aynı yönetici ile) denetlenir: aynı anda iki aktarım sınırı aşamaz', async () => {
    const limits = {
      assertCanAdd: jest.fn(async (_shop: string, _kind: string, _n: number, m?: unknown) => {
        if (m) throw new BadRequestException('Limit aşıldı');
      }),
    };
    const { service, dataSource, written } = setup([], limits);
    await expect(run(() => service.apply('customers', file('Ad\nA\nB\n'), 'skip'))).rejects.toThrow('Limit aşıldı');
    expect(limits.assertCanAdd).toHaveBeenLastCalledWith(SHOP, 'customers', 2, dataSource.manager);
    expect(written).toHaveLength(0);
  });

  it('zorunlu sütun yoksa açıklayıcı hata verir; dosya boşsa reddeder', async () => {
    const { service } = setup();
    await expect(run(() => service.preview('customers', file('Telefon\n123'), 'skip'))).rejects.toThrow(/Zorunlu sütun/);
    await expect(run(() => service.preview('customers', file('Ad\n'), 'skip'))).rejects.toThrow(/veri satırı yok/);
  });

  it('şablon: xlsx ve csv başlıkları döner', async () => {
    const { service } = setup();
    const csv = await service.template('suppliers', 'csv');
    expect(String(csv.body)).toContain('Yetkili');
    const xlsx = await service.template('materials', 'xlsx');
    expect(Buffer.isBuffer(xlsx.body)).toBe(true);
    expect(xlsx.fileName).toBe('sablon-materials.xlsx');
  });
});
