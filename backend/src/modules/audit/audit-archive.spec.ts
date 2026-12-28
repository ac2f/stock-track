import { AuditQueryService } from './audit-query.service';
import { archiveAuditLogs, ArchivedRow, packRows, rewriteArchives, unpackRows } from './audit-archive';
import { AuditService } from './audit.service';

const row = (x: Partial<ArchivedRow>): ArchivedRow => ({
  id: 'r', created_at: '2025-01-01T10:00:00+00:00', shop_id: 's1', user_id: 'u1', user_name: 'Ayşe', actor_role: 'member', action: 'update',
  entity: 'customers', entity_id: 'c1', summary: 'Işık Çelik\n"tırnak"', changes: { phone: '555' }, status: 200, ip: null, ...x,
});

describe('denetim kaydı arşivi', () => {
  it('sıkıştırılan kayıt bire bir geri açılır (satır sonu ve Türkçe harf dahil)', async () => {
    const rows = [row({}), row({ id: 'r2', changes: null, summary: null })];
    expect(await unpackRows(await packRows(rows))).toEqual(rows);
  });

  it('gün başına, işletme başına bir parça yazar; çalışan listesine yalnız başarılı işlem girer', async () => {
    const days = ['2025-01-01', null];
    const inserts: unknown[][] = [];
    const m = {
      query: async (sql: string, p: unknown[]) => {
        if (sql.includes('DELETE FROM audit_logs')) return [row({}), row({ shop_id: 's2', user_id: 'u2', status: null })].map((r) => ({ row: r }));
        if (sql.includes('INSERT INTO audit_archives')) inserts.push(p);
        return [];
      },
    };
    const ds = { query: async () => [{ day: days.shift() }], transaction: (fn: (t: typeof m) => unknown) => fn(m) };
    expect(await archiveAuditLogs(ds as never, 365, new Date('2026-12-28T10:00:00Z'))).toBe(2);
    expect(inserts.map((p) => p.slice(0, 5))).toEqual([
      ['s1', '2025-01-01', 1, ['u1'], ['u1']],
      ['s2', '2025-01-01', 1, ['u2'], []],
    ]);
  });

  it('kişisel veri karartması arşivdeki kaydı da temizler, ötekilere dokunmaz', async () => {
    const other = row({ id: 'r2', entity_id: 'c2' });
    const visit = row({ id: 'r3', entity: 'field_appointments', entity_id: 'a1', changes: { address: 'Gizli Sk. 1', status: 'planned' }, summary: null });
    let data = await packRows([row({}), other, visit]);
    const m = {
      query: async (sql: string, p: unknown[]) => {
        if (sql.startsWith('SELECT id FROM audit_archives')) return [{ id: 'k1' }];
        if (sql.startsWith('SELECT data FROM audit_archives')) return [{ data }];
        if (sql.includes('FROM field_appointments a')) return [{ id: 'a1' }];
        if (sql.startsWith('UPDATE audit_archives')) data = p[1] as Buffer;
        return [];
      },
    };
    const svc = new AuditService({} as never, { transaction: (fn: (t: typeof m) => unknown) => fn(m) } as never);
    await svc.redactEntity('customers', 'c1', 's1');
    const after = await unpackRows(data);
    expect(after[0]).toMatchObject({ id: 'r', user_name: 'Ayşe', changes: null, summary: '[kişisel veri silindi]' });
    expect(after[1]).toEqual(other);
    expect(after[2].changes).toEqual({ status: 'planned' });
  });

  it('değişen satır yoksa parça yeniden yazılmaz', async () => {
    const data = await packRows([row({})]);
    const query = jest.fn(async (sql: string) => (sql.startsWith('SELECT id') ? [{ id: 'k1' }] : [{ data }]));
    expect(await rewriteArchives({ query } as never, 's1', ['c1'], () => null)).toBe(0);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('işletme yöneticisi yalnız kendi işletmesinin arşivini görür, çalışan hiç göremez', async () => {
    const query = jest.fn(async () => []);
    const svc = new AuditQueryService({ query } as never);
    await svc.archiveMonths({ isOwner: false, access: { shopId: 's1', isAdmin: true } }, 'baska');
    expect((query.mock.calls as unknown[][])[0][1]).toEqual(['s1']);
    await expect(svc.archiveMonths({ isOwner: false, access: { shopId: 's1', isAdmin: false } })).rejects.toThrow(/yalnız işletme yöneticisi/);
    await expect(svc.archiveRows({ isOwner: false, access: null }, '2025-01').next()).rejects.toThrow(/yalnız işletme yöneticisi/);
  });
});
