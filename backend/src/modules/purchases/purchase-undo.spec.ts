import { BadRequestException, ConflictException } from '@nestjs/common';
import { PurchaseOrder } from './entities/purchase-order.entity';
import { PurchaseUndoService } from './purchase-undo.service';

/** Alımı geri alma: 3 tabaka (100 ₺) + 10 adet (20 ₺) = 500 ₺. */
describe('PurchaseUndoService', () => {
  function build(o: { cut?: string[]; pieces?: number } = {}) {
    const order = { id: 'a1', warehouseId: 'd1', currency: 'TRY', vatMode: 'none', totalAmount: 500 };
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
    const plates = { adjustStock: jest.fn(), removeMissingSheet: jest.fn() };
    const audit = { record: jest.fn() };
    const service = new PurchaseUndoService({ manager, transaction: (cb: (m: unknown) => unknown) => cb(manager) } as never, plates as never, audit as never);
    return { service, order, items, plates, audit, removed };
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
    expect(items[0]).toMatchObject({ quantity: 1, lineTotal: 100, plateId: 'p2' });
    expect(items[1]).toMatchObject({ quantity: 6, lineTotal: 120 });
    expect(order.totalAmount).toBe(220);
    expect(removed).toEqual([]);
  });

  it('ekranda görülenden sonra stok değiştiyse hiçbir şey yapılmaz; kalan yoksa söylenir', async () => {
    const a = build({ cut: ['p2'] });
    await expect(a.service.undo('a1', 13)).rejects.toBeInstanceOf(ConflictException);
    expect(a.plates.removeMissingSheet).not.toHaveBeenCalled();
    await expect(build({ cut: ['p1', 'p2', 'p3'], pieces: 0 }).service.undo('a1', 1)).rejects.toBeInstanceOf(BadRequestException);
  });
});
