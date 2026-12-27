import { DataSource } from 'typeorm';
import { seedShopDefaults } from './seed';
import { AppSetting } from '../modules/settings/entities/app-setting.entity';
import { MaterialCategoryEntity } from '../modules/materials/entities/material-category.entity';
import { MaterialPlate } from '../modules/materials/entities/material-plate.entity';
import { StockLevel } from '../modules/materials/entities/stock-level.entity';
import { ProcessingRate } from '../modules/processing/entities/processing-rate.entity';
import { Warehouse } from '../modules/warehouses/entities/warehouse.entity';

type Row = Record<string, any>;

/** Bellekte tablo: `where` eşitliği, FindOperator IsNull ve soft-delete süzgeci. */
function fakeSource(tables: Map<unknown, Row[]>) {
  let n = 0;
  const repo = (entity: unknown) => {
    const rows = tables.get(entity) ?? tables.set(entity, []).get(entity)!;
    const hit = (r: Row, o: { where?: Row; withDeleted?: boolean } = {}) =>
      (o.withDeleted || !r.deletedAt) &&
      Object.entries(o.where ?? {}).every(([k, v]) => (v?.type === 'isNull' ? r[k] == null : r[k] === v));
    return {
      create: (x: Row) => ({ ...x }),
      save: async (x: Row | Row[]) => {
        for (const r of [x].flat()) if (!rows.includes(r)) rows.push(Object.assign(r, { id: r.id ?? `n${++n}` }));
        return x;
      },
      find: async (o?: Row) => rows.filter((r) => hit(r, o)),
      findOne: async (o?: Row) => rows.find((r) => hit(r, o)) ?? null,
      count: async (o?: Row) => rows.filter((r) => hit(r, o)).length,
    };
  };
  return { getRepository: repo } as unknown as DataSource;
}

/** Sunucu her açılışta çağırır: işletmenin kendi düzenine dokunmamalı. */
describe('seedShopDefaults (açılışta yeniden çalışınca)', () => {
  const run = async (extra: [unknown, Row[]][] = []) => {
    const t = new Map<unknown, Row[]>([[Warehouse, [{ id: 'm', code: 'MERKEZ' }, { id: 'd2', code: 'DEPO2' }]], ...extra]);
    await seedShopDefaults(fakeSource(t));
    return t;
  };

  it('yalnız ikinci depoda duran mal merkez depoya ikinci kez yazılmaz', async () => {
    const t = await run([
      [MaterialPlate, [{ id: 'p1', quantityInStock: '5.00' }]],
      [StockLevel, [{ id: 'l1', plateId: 'p1', warehouseId: 'd2', ownerCustomerId: null, quantity: 5 }]],
    ]);
    expect(t.get(StockLevel)).toHaveLength(1);
  });

  it('hiç depo kaydı olmayan eski malın stoğu merkez depoya yazılır (müşteri malı sayılmaz)', async () => {
    const t = await run([
      [MaterialPlate, [{ id: 'p1', quantityInStock: '5.00' }]],
      [StockLevel, [{ id: 'l1', plateId: 'p1', warehouseId: 'd2', ownerCustomerId: 'c1', quantity: 2 }]],
    ]);
    expect(t.get(StockLevel)![1]).toMatchObject({ plateId: 'p1', warehouseId: 'm', quantity: 5 });
  });

  it('silinen örnek malzeme türü ve tarife geri gelmez', async () => {
    const t = await run();
    const gone = t.get(MaterialCategoryEntity)!.find((c) => c.code === 'forex')!;
    gone.deletedAt = new Date();
    for (const r of t.get(ProcessingRate)!) r.deletedAt = new Date();
    const own = { id: 'r', name: 'Benim tarifem', isDefault: false };
    t.get(ProcessingRate)!.push(own);
    await seedShopDefaults(fakeSource(t));
    expect(gone.deletedAt).toBeInstanceOf(Date);
    expect(t.get(ProcessingRate)!.filter((r) => !r.deletedAt)).toEqual([own]);
    expect(t.get(AppSetting)).toHaveLength(1);
  });

  it('yeni işletmede varsayılanlar kurulur', async () => {
    const t = await run();
    expect(t.get(ProcessingRate)!.filter((r) => r.isDefault)).toHaveLength(1);
    expect(t.get(MaterialCategoryEntity)!.length).toBeGreaterThan(5);
  });
});
