import { BadRequestException, ConflictException } from '@nestjs/common';
import { PurchaseOrder } from './entities/purchase-order.entity';
import { PurchaseUndoService, PurchaseLine } from './purchase-undo.service';

/** Alımı geri alma: 3 tabaka (100 ₺) + 10 adet (20 ₺) = 500 ₺. */
describe('PurchaseUndoService', () => {
  function build(o: { cut?: string[]; pieces?: number } = {}) {
    const order = { id: 'a1', purchaseDate: new Date('2026-01-10'), warehouseId: 'd1', currency: 'TRY', vatMode: 'none', totalAmount: 500 };
    const items = [
      { id: 'k1', plateId: 'p1', quantity: '3.00', unitPrice: '100.00', lineTotal: '300.00', plate: { name: 'Pleksi', templateId: 't1', measurementType: 'area' } },
      { id: 'k2', plateId: 'v1', quantity: '10.00', unitPrice: '20.00', lineTotal: '200.00', plate: { name: 'Vida', templateId: 't2', measurementType: 'piece' } },
    ];
    const sheets = ['p1', 'p2', 'p3'].map((id) => ({
      id, sku: `PLK-${id}`, template_id: 't1', width_mm: '2000', height_mm: o.cut?.includes(id) ? '500' : '3000', size_w: '2000', size_h: '3000', quantity_in_stock: '1',
    }));
    const removed: unknown[] = [];
    const manager = {
      findOne: jest.fn(async (e: unknown) => (e === PurchaseOrder ? order : null)),
      find: jest.fn(async () => items),
      query: jest.fn(async (sql: string) =>
        sql.includes('shop_transfers') ? [] : sql.includes('stock_levels') ? [{ quantity: String(o.pieces ?? 10) }] : sheets),
      save: jest.fn(async (_e: unknown, v: unknown) => v),
      softRemove: jest.fn(async (_e: unknown, v: { id: string }) => (removed.push(v.id), v)),
    };
    const plates = { adjustStock: jest.fn(), removeMissingSheet: jest.fn(), create: jest.fn() };
    const audit = { record: jest.fn() };
    const service = new PurchaseUndoService({ manager, transaction: (cb: (m: unknown) => unknown) => cb(manager) } as never, plates as never, audit as never);
    const setQty = async (index: number, target: number) => {
      const lines: PurchaseLine[] = await service.inspect(manager as never, order as never, true);
      await service.changeQuantity(manager as never, order as never, lines[index], target);
    };
    return { service, order, items, plates, audit, removed, setQty };
  }
  const sheetsOut = (p: { removeMissingSheet: jest.Mock }) => p.removeMissingSheet.mock.calls.map((c) => c[1]);

  it('mal yerindeyse hepsi stoktan çıkar, alım listeden kalkar, geçmişe yazılır', async () => {
    const { service, plates, audit, removed } = build();
    expect(await service.preview('a1')).toMatchObject({ full: true, returnable: 13 });
    expect(await service.undo('a1', 13)).toEqual({ removed: true });
    expect(sheetsOut(plates)).toEqual(['p1', 'p2', 'p3']);
    expect(plates.adjustStock.mock.calls[0].slice(0, 3)).toEqual(['v1', 'd1', -10]);
    expect(removed).toEqual(['k1', 'k2', 'a1']);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'delete', entity: 'purchases', entityId: 'a1' }));
  });

  it('bir kısmı kullanıldıysa yalnız kalan çıkar; alım kullanılanla ve doğru toplamla kalır', async () => {
    const { service, order, items, plates, removed } = build({ cut: ['p2'], pieces: 4 });
    const p = await service.preview('a1');
    expect(p).toMatchObject({ full: false, returnable: 6 });
    expect(p.lines[0].used[0]).toMatch(/PLK-p2: kesildi/);
    expect(await service.undo('a1', 6)).toEqual({ removed: false });
    expect(sheetsOut(plates)).toEqual(['p1', 'p3']);
    expect(plates.adjustStock.mock.calls[0][2]).toBe(-4);
    expect(items[0]).toMatchObject({ quantity: 1, lineTotal: 100, plateId: 'p2', plate: { id: 'p2', name: 'Pleksi' } });
    expect(items[1]).toMatchObject({ quantity: 6, lineTotal: 120 });
    expect(order.totalAmount).toBe(220);
    expect(removed).toEqual([]);
  });

  it('stok geçmişinden tek satır silinirse öteki satıra dokunulmaz', async () => {
    const { service, order, plates, removed } = build();
    expect(await service.preview('a1', ['p2'])).toMatchObject({ returnable: 3, lines: [{ name: 'Pleksi' }] });
    expect(await service.undo('a1', 3, ['p2'])).toEqual({ removed: false });
    expect(sheetsOut(plates)).toEqual(['p1', 'p2', 'p3']);
    expect(plates.adjustStock).not.toHaveBeenCalled();
    expect(removed).toEqual(['k1']);
    expect(order.totalAmount).toBe(200);
  });

  it('kuruşun altındaki birim fiyat (0,125 → 0,13 saklanır) kalan tutarı bozmaz', async () => {
    const { service, order, items } = build({ pieces: 400 });
    Object.assign(items[1], { quantity: '1000.00', unitPrice: '0.13', lineTotal: '125.00' });
    items.splice(0, 1);
    await service.undo('a1', 400);
    expect(items[0]).toMatchObject({ quantity: 600, lineTotal: 75 });
    expect(order.totalAmount).toBe(75);
  });

  it('tabaka adedi azalınca sondan dokunulmamış tabaka çıkar; ilk tabaka ve kullanılan yerinde kalır', async () => {
    const a = build();
    await a.setQty(0, 1);
    expect(sheetsOut(a.plates)).toEqual(['p2', 'p3']);
    expect(a.items[0]).toMatchObject({ quantity: 1, plateId: 'p1' });
    const b = build({ cut: ['p3'] });
    await b.setQty(0, 1);
    expect(sheetsOut(b.plates).sort()).toEqual(['p1', 'p2']);
    expect(b.items[0]).toMatchObject({ plateId: 'p3', plate: { id: 'p3' } });
    await expect(build({ cut: ['p3'] }).setQty(0, 0)).rejects.toThrow(/en az 1 olabilir.*PLK-p3: kesildi/);
    await expect(build().setQty(0, 1.5)).rejects.toThrow(/tam sayı/);
  });

  it('tabaka adedi artınca fark kadar yeni tabaka aynı alıma bağlı açılır', async () => {
    const a = build();
    await a.setQty(0, 5);
    const [dto, , meta] = a.plates.create.mock.calls[0];
    expect(dto).toMatchObject({ templateId: 't1', quantityInStock: 2, warehouseId: 'd1' });
    expect(meta).toMatchObject({ type: 'purchase', refType: 'purchase', refId: 'a1' });
  });

  it('ekranda görülenden sonra stok değiştiyse hiçbir şey yapılmaz; kalan yoksa söylenir', async () => {
    const a = build({ cut: ['p2'] });
    await expect(a.service.undo('a1', 13)).rejects.toBeInstanceOf(ConflictException);
    expect(a.plates.removeMissingSheet).not.toHaveBeenCalled();
    await expect(build({ cut: ['p1', 'p2', 'p3'], pieces: 0 }).service.undo('a1', 1)).rejects.toBeInstanceOf(BadRequestException);
  });
});
