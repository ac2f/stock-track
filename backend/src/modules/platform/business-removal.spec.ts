import { BusinessRemovalService, KEEP_ON_PURGE, sameName } from './business-removal.service';

const build = (query: jest.Mock, createBackup = jest.fn(async () => ({ fileName: 'y.sql.gz' }))) => {
  const ds = { query, transaction: (f: (m: { query: jest.Mock }) => unknown) => f({ query }) };
  return { createBackup, svc: new BusinessRemovalService(ds as never, { createBackup } as never, { assertCanAddBusiness: jest.fn() } as never, { get: () => undefined } as never) };
};

describe('işletme silme', () => {
  it('ad aynı yazılmadan silinmez', async () => {
    expect(sameName(' örnek  tabela ', 'Örnek Tabela')).toBe(true);
    const query = jest.fn(async () => [{ name: 'Örnek Tabela' }]);
    await expect(build(query).svc.remove('x', 'Örnek')).rejects.toThrow('adıyla aynı değil');
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('süresi dolan yoksa yedek alınmaz; yedek alınamazsa hiçbir şey silinmez', async () => {
    const none = build(jest.fn(async () => []));
    expect(await none.svc.purgeDue()).toBe(0);
    expect(none.createBackup).not.toHaveBeenCalled();
    const query = jest.fn(async () => [{ id: 's', name: 'A' }]);
    const bad = build(query, jest.fn(async () => { throw new Error('disk dolu'); }));
    await expect(bad.svc.purgeDue()).rejects.toThrow('disk dolu');
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('bağlı tablolar sonraki geçişte silinir; denetim kaydına dokunulmaz', async () => {
    const deleted: string[] = [];
    const query = jest.fn(async (sql: string) => {
      if (sql.startsWith('SELECT id, name')) return [{ id: 's', name: 'A' }];
      if (sql.includes('information_schema')) return ['audit_logs', 'customers', 'quotes'].map((table_name) => ({ table_name }));
      if (sql.startsWith('SELECT owner_id')) return [{ owner_id: null }];
      if (sql.startsWith('SELECT')) return [{ user_id: 'u' }];
      const t = /^DELETE FROM "(\w+)"/.exec(sql)?.[1];
      if (t === 'customers' && !deleted.includes('quotes')) throw Object.assign(new Error('fk'), { code: '23503' });
      if (t) deleted.push(t);
      return [];
    });
    expect(await build(query).svc.purgeDue()).toBe(1);
    expect(deleted).toEqual(['quotes', 'customers']);
    expect(KEEP_ON_PURGE.has('audit_logs')).toBe(true);
  });
});
