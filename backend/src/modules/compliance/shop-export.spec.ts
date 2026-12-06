import { ShopScopedEntity } from '../../common/shop/shop-scoped.entity';
import { csvCell, ShopExportService } from './shop-export.service';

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
    getMetadata: () => meta('shops', Global, ['id', 'name', 'api_key']),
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
    expect(service.tables()).toEqual([{ name: 'customers', columns: ['id', 'shop_id', 'name'] }]);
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
  });

  it('CSV hücreleri kaçışlanır ve formül enjeksiyonu önlenir', () => {
    expect(csvCell('a;b')).toBe('"a;b"');
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell(-12.5)).toBe('-12.5');
    expect(csvCell(null)).toBe('');
  });
});
