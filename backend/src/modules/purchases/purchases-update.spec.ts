import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ShopContext } from '../../common/shop/shop-context';
import { SupplierMaterialPrice } from '../materials/entities/supplier-material-price.entity';
import { Supplier } from '../suppliers/entities/supplier.entity';
import { PurchaseOrderItem } from './entities/purchase-order-item.entity';
import { PurchaseOrder } from './entities/purchase-order.entity';
import { PurchaseUndoService } from './purchase-undo.service';
import { PurchasesService } from './purchases.service';

/** Yanlış girilen alımı düzeltme: fiyat, tedarikçi, tarih, not. Stok hiç değişmez. */
describe('PurchasesService.update', () => {
  const createdAt = new Date('2026-01-10T09:00:00Z');
  function build(o: { vat?: boolean; transfer?: boolean; removed?: boolean; debt?: number; listPrice?: { price: number; at: Date } } = {}) {
    const order: Record<string, unknown> = {
      id: 'a1', warehouseId: 'd1', supplierId: 's1', purchaseDate: createdAt, createdAt, note: 'irsaliye 5', currency: 'TRY',
      totalAmount: 180000, vatMode: o.vat ? 'excluded' : 'none', netTotal: 0, vatTotal: 0, withholdingTotal: 0,
      paymentTermDays: 30, dueDate: '2026-02-09',
    };
    const items: Record<string, unknown>[] = [
      { id: 'k1', plateId: 'p1', quantity: '10.00', unitPrice: '18000.00', lineTotal: '180000.00', vatRate: o.vat ? '20.00' : null, withholdingTenths: 0, plate: { name: 'Pleksi 3 mm', templateId: 't1' } },
    ];
    const list = o.listPrice ? [{ price: String(o.listPrice.price), priceUpdatedAt: o.listPrice.at, currency: 'TRY', plate: { templateId: 't1' } }] : [];
    const saved: unknown[] = [];
    const supplier = { id: 's1', name: 'Yanlış Malzeme', deletedAt: o.removed ? new Date() : null };
    const manager = {
      findOne: jest.fn(async (e: unknown, q: { where: { id: string } }) => {
        if (e === PurchaseOrder) return q.where.id === 'a1' ? order : null;
        if (e === Supplier) return q.where.id === 's2' ? { id: 's2', name: 'Doğru Malzeme' } : supplier;
        return null;
      }),
      find: jest.fn(async (e: unknown) => (e === PurchaseOrderItem ? items : e === SupplierMaterialPrice ? list : [])),
      query: jest.fn(async (sql: string) =>
        sql.includes('shop_transfers') ? (o.transfer ? [{ n: 1 }] : [])
        : sql.includes('on_credit') ? (o.debt ? [{ sid: 's1', currency: 'TRY', amount: String(o.debt), due: null }] : [])
        : sql.includes('stock_levels') ? [{ quantity: '6.00' }] : []),
      softRemove: jest.fn(async (_e: unknown, v: unknown) => v),
      save: jest.fn(async (v: unknown) => (saved.push(v), v)),
    };
    const plates = { adjustStock: jest.fn(), create: jest.fn() };
    const audit = { record: jest.fn(async () => undefined) };
    const service = new PurchasesService(
      { findOne: async () => order } as never,
      plates as never,
      {} as never,
      { transaction: (cb: (m: unknown) => unknown) => cb(manager) } as never,
      {} as never,
      { get: jest.fn() } as never,
      audit as never,
      new PurchaseUndoService({} as never, plates as never, audit as never),
    );
    const run = (dto: object, id = 'a1') =>
      ShopContext.forShop('11111111-1111-4111-8111-111111111111', () => service.update(id, dto as never));
    return { run, order, items, list, plates, audit, saved, supplier, manager };
  }

  it('fiyatı düzeltir: kalem ve belge toplamı yeni fiyattan; stok değişmez', async () => {
    const { run, order, items, plates } = build();
    await run({ items: [{ id: 'k1', unitPrice: 1800 }] });
    expect(items[0]).toMatchObject({ unitPrice: 1800, lineTotal: 18000 });
    expect(order.totalAmount).toBe(18000);
    expect(plates.adjustStock).not.toHaveBeenCalled();
    expect(plates.create).not.toHaveBeenCalled();
  });

  it("KDV'li alımda matrah, KDV ve genel toplam belgenin kendi oranıyla yeniden hesaplanır", async () => {
    const { run, order, items } = build({ vat: true });
    await run({ items: [{ id: 'k1', unitPrice: 1800 }] });
    expect(items[0]).toMatchObject({ netAmount: 18000, vatAmount: 3600 });
    expect(order).toMatchObject({ netTotal: 18000, vatTotal: 3600, totalAmount: 21600, vatMode: 'excluded' });
  });

  it('tedarikçi, tarih ve not değişir; vade yeni tarihe göre kayar; boş not silinir', async () => {
    const { run, order } = build();
    await run({ supplierId: 's2', purchaseDate: '2026-01-05', note: '' });
    expect(order).toMatchObject({ supplierId: 's2', note: null, dueDate: '2026-02-04', totalAmount: 180000 });
  });

  it('peşin alım borca çevrilir, vadesi değişir ve kaldırılır', async () => {
    const { run, order, audit } = build();
    order.onCredit = false;
    await run({ onCredit: true, paymentTermDays: 45 });
    expect(order).toMatchObject({ onCredit: true, paymentTermDays: 45, dueDate: '2026-02-24' });
    expect((audit.record.mock.calls as unknown as { summary: string }[][])[0][0].summary).toContain('ödeme: peşin → borç · vade: 30 → 45 gün');
    await run({ paymentTermDays: 0 });
    expect(order).toMatchObject({ onCredit: true, paymentTermDays: null, dueDate: null });
  });

  it('peşin alımın varsayılan vadesi, borca çevrilince kendiliğinden borcun vadesi olmaz', async () => {
    const { run, order } = build();
    order.onCredit = false;
    await run({ onCredit: true });
    expect(order).toMatchObject({ onCredit: true, paymentTermDays: null, dueDate: null });
  });

  it('silinmiş tedarikçinin hesabı düzeltmeyle yeniden açılırsa tedarikçi listeye döner; kapalı kalırsa dönmez', async () => {
    const inShop = async (b: ReturnType<typeof build>) => {
      await b.run({ items: [{ id: 'k1', unitPrice: 1800 }] });
      return b;
    };
    const open = await inShop(build({ removed: true, debt: 500 }));
    expect(open.supplier.deletedAt).toBeNull();
    expect(open.saved).toContain(open.supplier);
    expect((open.audit.record.mock.calls as unknown as { summary: string }[][])[0][0].summary).toContain('Yanlış Malzeme listeye geri geldi');
    expect((await inShop(build({ removed: true }))).supplier.deletedAt).not.toBeNull();
  });

  it('hesaba bakarken tedarikçi kilitlenir: o anda başlayan silme beklemezse borç sahipsiz kalır', async () => {
    const { run, manager } = build({ debt: 100 });
    await run({ note: 'x' });
    const looks = manager.findOne.mock.calls.filter(([e]) => e === Supplier).map(([, q]) => (q as { lock?: unknown }).lock);
    expect(looks).toContainEqual({ mode: 'pessimistic_write' });
  });

  it('kimin neyi değiştirdiği yazılır: eski ve yeni değer', async () => {
    const { run, audit } = build();
    await run({ supplierId: 's2', items: [{ id: 'k1', unitPrice: 1800 }] });
    const rec = (audit.record.mock.calls as unknown as { entity: string; entityId: string; summary: string }[][])[0][0];
    expect(rec).toMatchObject({ entity: 'purchases', entityId: 'a1', action: 'update' });
    expect(rec.summary).toContain('Yanlış Malzeme → Doğru Malzeme');
    expect(rec.summary).toMatch(/Pleksi 3 mm fiyatı: 18\.000,00 → 1\.800,00/);
  });

  it('hiçbir şey değişmediyse kayıt da geçmiş satırı da yazılmaz', async () => {
    const { run, audit, saved } = build();
    await run({ supplierId: 's1', note: 'irsaliye 5', items: [{ id: 'k1', unitPrice: 18000 }] });
    expect(saved).toHaveLength(0);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('alımla birlikte fiyat listesine işlenen yanlış fiyat da düzelir; sonradan girilen fiyata dokunulmaz', async () => {
    const at = new Date(createdAt.getTime() + 2000);
    const a = build({ listPrice: { price: 18000, at } });
    await a.run({ items: [{ id: 'k1', unitPrice: 1800 }] });
    expect(a.list[0].price).toBe(1800);
    const b = build({ listPrice: { price: 18000, at: new Date('2026-03-01') } });
    await b.run({ items: [{ id: 'k1', unitPrice: 1800 }] });
    expect(b.list[0].price).toBe('18000');
  });

  it('miktar değişince stok aradaki fark kadar değişir, toplam yeni miktardan', async () => {
    const a = build();
    await a.run({ items: [{ id: 'k1', quantity: 12 }] });
    expect(a.plates.adjustStock.mock.calls[0].slice(0, 3)).toEqual(['p1', 'd1', 2]);
    expect(a.order.totalAmount).toBe(216000);
    const b = build();
    await b.run({ items: [{ id: 'k1', quantity: 5, unitPrice: 100 }] });
    expect(b.plates.adjustStock.mock.calls[0].slice(0, 3)).toEqual(['p1', 'd1', -5]);
    expect(b.order.totalAmount).toBe(500);
    expect((b.audit.record.mock.calls as unknown as { summary: string }[][])[0][0].summary).toContain('miktarı: 10 → 5');
  });

  it('kuruşun altındaki birim fiyat: miktar ve fiyat düzeltmesi yuvarlanmamış fiyattan hesaplanır', async () => {
    const { run, items, audit } = build();
    Object.assign(items[0], { quantity: '1000.00', unitPrice: '0.13', lineTotal: '125.00' });
    await run({ items: [{ id: 'k1', quantity: 2000 }] });
    expect(items[0]).toMatchObject({ quantity: 2000, lineTotal: 250 });
    await run({ items: [{ id: 'k1', unitPrice: 0.135 }] });
    expect(items[0]).toMatchObject({ lineTotal: 270 });
    expect(JSON.stringify(audit.record.mock.calls)).toContain('0,125 → 0,135');
  });

  it('kullanılmış malın altına inilemez; hepsi 0 olursa geri almaya yönlendirir', async () => {
    await expect(build().run({ items: [{ id: 'k1', quantity: 3 }] })).rejects.toThrow(/en az 4 olabilir/);
    const a = build();
    a.items[0].quantity = '6.00';
    await expect(a.run({ items: [{ id: 'k1', quantity: 0 }] })).rejects.toThrow(/Geri al/);
  });

  it('işletmeler arası alım buradan değişmez; başka alımın kalemi ve olmayan alım reddedilir', async () => {
    await expect(build({ transfer: true }).run({ note: 'x' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(build().run({ items: [{ id: 'yok', unitPrice: 1 }] })).rejects.toBeInstanceOf(BadRequestException);
    await expect(build().run({ note: 'x' }, 'yok')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('PurchasesService okuma', () => {
  it('geri alınmış kalem listede ve ayrıntıda görünmez, tükenmiş malzemenin kalemi görünür', async () => {
    const order = () => ({
      id: 'a1',
      items: [
        { id: 'k1', deletedAt: null, plate: { deletedAt: new Date() } },
        { id: 'k2', deletedAt: new Date(), plate: { deletedAt: null } },
      ],
    });
    const repo = { findOne: async () => order(), findAndCount: async () => [[order()], 1] };
    const s = new PurchasesService(repo as never, {} as never, {} as never, {} as never, {} as never, { get: jest.fn() } as never, {} as never, {} as never);
    expect((await s.findOne('a1')).items.map((i) => i.id)).toEqual(['k1']);
    expect((await s.findAll({ page: 1, limit: 20 } as never)).items[0].items.map((i) => i.id)).toEqual(['k1']);
  });
});
