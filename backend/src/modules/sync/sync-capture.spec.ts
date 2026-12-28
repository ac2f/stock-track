import { ConflictException } from '@nestjs/common';
import { captureFunctionSql } from './sync-capture';
import { SyncFeedService } from './sync-feed.service';
import { SyncReplicasService } from './sync-replicas.service';

/** Kayıtlı yerel sunucu yokken merkez günlük tutmaz; ilk yerel sunucu eklenirken hiçbir değişiklik kaçmaz. */
describe('Eşitleme günlüğü: yerel sunucu yokken yazılmaz', () => {
  it('merkez kayıtlı yerel sunucuya bakar, yerel sunucu her zaman yazar', () => {
    expect(captureFunctionSql(false)).toMatch(/IF NOT EXISTS \(SELECT 1 FROM sync_replicas WHERE deleted_at IS NULL\) THEN RETURN NULL/);
    expect(captureFunctionSql(true)).not.toContain('sync_replicas');
  });

  const service = (fail?: { code: string }) => {
    const steps: string[] = [];
    const m = {
      query: async (sql: string) => {
        steps.push(sql);
        if (fail && sql.startsWith('LOCK')) throw fail;
      },
      save: async (x: object) => (steps.push('save'), { id: 'r1', ...x }),
    };
    const repo = { create: (x: object) => x, manager: { transaction: (fn: (t: typeof m) => unknown) => fn(m) } };
    return { steps, svc: new SyncReplicasService(repo as never, {} as never) };
  };

  it('yerel sunucu, süren yazmaların bitmesini bekleyen kilitten sonra kaydedilir', async () => {
    const { steps, svc } = service();
    await svc.create({ name: 'Atölye' }, 'u1');
    expect(steps[1]).toBe('LOCK TABLE sync_replicas IN ACCESS EXCLUSIVE MODE');
    expect(steps[2]).toBe('save');
  });

  it('kilit alınamazsa kaydetmez ve anlaşılır hata verir', async () => {
    const { steps, svc } = service({ code: '55P03' });
    await expect(svc.create({ name: 'Atölye' }, 'u1')).rejects.toBeInstanceOf(ConflictException);
    expect(steps).not.toContain('save');
  });

  it('günlük boşken sıra, silinen son sıranın altına inmez', async () => {
    const query = jest.fn(async () => [{ seq: '500' }]);
    const feed = new SyncFeedService({ query } as never, { get: () => 60 } as never);
    expect(await feed.currentSeq()).toBe('500');
    expect(String((query.mock.calls as unknown[][])[0][0])).toMatch(/GREATEST[\s\S]*sync_pruned_seq/);
  });
});
