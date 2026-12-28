import { ShopScopedEntity } from '../../common/shop/shop-scoped.entity';
import { EventEmitter } from 'events';
import { DownloadAborted, responseWriter } from './compliance.controller';
import { csvCell, EXPORT_FILE_BATCH, EXTRA_TABLES, ShopExportService } from './shop-export.service';

class Musteri extends ShopScopedEntity {}
class Global {}

const col = (databaseName: string) => ({ databaseName });
const meta = (tableName: string, target: unknown, cols: string[]) => ({ tableName, target, tableType: 'regular', columns: cols.map(col) });

function build() {
  const queries: { sql: string; params: unknown[] }[] = [];
  const ds = {
    entityMetadatas: [
      meta('customers', Musteri, ['id', 'shop_id', 'name', 'portal_token']),
      meta('users', Global, ['id', 'password_hash']),
    ],
    getMetadata: () => meta('shops', Global, ['id', 'name', 'api_key', 'admin_note']),
    query: jest.fn((sql: string, params: unknown[]) => {
      queries.push({ sql, params });
      if (sql.includes('FROM "customers"')) return Promise.resolve([{ id: 'c1', shop_id: 'S', name: 'Ali' }]);
      if (sql.includes('FROM shops')) return Promise.resolve([{ id: 'S', name: 'Dükkân' }]);
      return Promise.resolve([]);
    }),
  };
  return { service: new ShopExportService(ds as never), queries };
}

describe('ShopExportService', () => {
  it('yalnız dükkâna bağlı tabloları ve gizli olmayan sütunları dışa aktarır', () => {
    const { service } = build();
    const own = service.tables().filter((t) => !EXTRA_TABLES.includes(t));
    expect(own).toEqual([{ name: 'customers', columns: ['id', 'shop_id', 'name'] }]);
  });

  it('her sorgu dükkân kimliğiyle süzülür (başka dükkân verisi çıkmaz)', async () => {
    const { service, queries } = build();
    const out: string[] = [];
    await service.streamJson('S', (c) => (out.push(c), Promise.resolve()));
    const parsed = JSON.parse(out.join('')) as { tables: { customers: { name: string }[] }; shop: { id: string } };
    expect(parsed.tables.customers).toEqual([{ id: 'c1', shop_id: 'S', name: 'Ali' }]);
    expect(parsed.shop.id).toBe('S');
    expect(queries.length).toBeGreaterThan(0);
    for (const q of queries) {
      expect(q.params[0]).toBe('S');
      expect(q.sql).toMatch(/shop_id = \$1|id = \$1/);
    }
    expect(out.join('')).not.toContain('portal_token');
    expect(out.join('')).not.toContain('api_key');
    // Sistem sahibinin işletme hakkındaki gizli notu sorulmaz bile.
    expect(queries.some((q) => q.sql.includes('admin_note'))).toBe(false);
  });

  it('CSV hücreleri kaçışlanır ve formül enjeksiyonu önlenir', () => {
    expect(csvCell('a;b')).toBe('"a;b"');
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell(-12.5)).toBe('-12.5');
    expect(csvCell(null)).toBe('');
  });

  it('işletmeler arası satışlar da dosyadadır; iki taraftan biri olmak yeter', () => {
    const t = build().service.tables().find((x) => x.name === 'shop_transfers');
    expect(t?.where).toBe('(from_shop_id = $1 OR to_shop_id = $1)');
    // Karşı işletmenin iç kayıtları yazılmaz.
    for (const c of ['supplier_id', 'purchase_order_id', 'sale_id', 'buyer_customer_id', 'created_by_id']) expect(t?.columns).not.toContain(c);
  });

  it('dosyalar az sayıda satırla okunur, JSON içinde base64, CSV içinde kısa nottur', async () => {
    const files = Array.from({ length: EXPORT_FILE_BATCH + 1 }, (_, i) => ({ id: `f${i}`, data: Buffer.from([1, 2, i]) }));
    const sizes: number[] = [];
    const table = { name: 'fotolar', columns: ['id', 'data'], files: ['data'] };
    const ds = {
      entityMetadatas: [],
      getMetadata: () => meta('shops', Global, ['id']),
      query: jest.fn((sql: string, params: unknown[]) => {
        if (!sql.includes('fotolar')) return Promise.resolve([]);
        const limit = Number(/LIMIT (\d+)/.exec(sql)![1]);
        sizes.push(limit);
        const from = params[1] ? files.findIndex((f) => f.id === params[1]) + 1 : 0;
        return Promise.resolve(files.slice(from, from + limit).map((f) => ({ ...f })));
      }),
    };
    const service = new ShopExportService(ds as never);
    jest.spyOn(service, 'tables').mockReturnValue([table]);
    const out: string[] = [];
    await service.streamJson('S', (c) => (out.push(c), Promise.resolve()));
    const rows = (JSON.parse(out.join('')) as { tables: { fotolar: { data: string }[] } }).tables.fotolar;
    expect(rows.map((r) => r.data)).toEqual(files.map((f) => f.data.toString('base64')));
    expect(sizes).toEqual([EXPORT_FILE_BATCH, EXPORT_FILE_BATCH]);
    expect(csvCell(Buffer.from([1, 2, 3]))).toContain('3 bayt');
  });

  it('indirme yarıda bırakılırsa bekleme biter, dinleyici birikmez', async () => {
    const res = Object.assign(new EventEmitter(), { destroyed: false, write: () => false });
    const write = responseWriter(res as never);
    const first = write('a');
    res.emit('drain');
    await first;
    const second = write('b');
    res.emit('close');
    await expect(second).rejects.toBeInstanceOf(DownloadAborted);
    expect(res.listenerCount('drain') + res.listenerCount('close')).toBe(0);
  });
});
