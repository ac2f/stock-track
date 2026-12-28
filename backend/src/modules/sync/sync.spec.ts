import express from 'express';
import { ShopContext } from '../../common/shop/shop-context';
import { safePrefix } from './sync-feed.service';
import { SyncPushService } from './sync-push.service';
import { decodeHeaderJson, encodeHeaderJson, encodeResultHeader, isReplaySecret, replaySecret } from './sync-replay.secret';
import { rejectOnReplica, shouldJournal, SyncRouteInfo, syncReplayMiddleware } from './sync-request';

const at = (msAgo: number, now: number) => new Date(now - msAgo);

describe('Eşitleme', () => {
  describe('safePrefix (açık transaction boşluğu)', () => {
    const now = Date.parse('2026-10-21T12:00:00Z');
    const row = (seq: number, msAgo: number) => ({ seq: String(seq), changed_at: at(msAgo, now) });

    it('ardışık sıraları olduğu gibi verir', () => {
      const { safe, waiting } = safePrefix([row(11, 1), row(12, 1), row(13, 1)], 10n, now, 60_000);
      expect(safe.map((r) => r.seq)).toEqual(['11', '12', '13']);
      expect(waiting).toBe(false);
    });

    it('yeni bir boşlukta durur (bitmemiş transaction beklenir)', () => {
      const { safe, waiting } = safePrefix([row(11, 1000), row(13, 1000), row(14, 500)], 10n, now, 60_000);
      expect(safe.map((r) => r.seq)).toEqual(['11']);
      expect(waiting).toBe(true);
    });

    it('imleçten hemen sonraki boşlukta hiç vermez', () => {
      const { safe, waiting } = safePrefix([row(12, 100)], 10n, now, 60_000);
      expect(safe).toEqual([]);
      expect(waiting).toBe(true);
    });

    it('eski boşluk geri alınmış sayılır ve geçilir', () => {
      const { safe, waiting } = safePrefix([row(11, 90_000), row(15, 90_000), row(16, 10)], 10n, now, 60_000);
      expect(safe.map((r) => r.seq)).toEqual(['11', '15', '16']);
      expect(waiting).toBe(false);
    });
  });

  describe('rota kararları', () => {
    const info = (p: Partial<SyncRouteInfo>): SyncRouteInfo => ({
      write: true,
      skip: false,
      journal: false,
      primaryOnly: false,
      shopWrite: false,
      noShopWrite: false,
      ...p,
    });

    it('dükkân verisine yazan istek giden kutusuna yazılır, okuma yazılmaz', () => {
      expect(shouldJournal(info({ shopWrite: true }))).toBe(true);
      expect(shouldJournal(info({ write: false, shopWrite: false }))).toBe(false);
    });

    it('nabız/oturum gibi işaretli uçlar yazılmaz; Corel klasör bildirimi yazılır', () => {
      expect(shouldJournal(info({ shopWrite: true, skip: true }))).toBe(false);
      expect(shouldJournal(info({ journal: true, noShopWrite: true }))).toBe(true);
    });

    it('yerel sunucuda ekip/kullanıcı/yedek gibi dükkânsız yazmalar ve işaretliler reddedilir', () => {
      expect(rejectOnReplica(info({ noShopWrite: true }))).toBe(true);
      expect(rejectOnReplica(info({ primaryOnly: true, shopWrite: true }))).toBe(true);
      expect(rejectOnReplica(info({ noShopWrite: true, skip: true }))).toBe(false); // oturum açma
      expect(rejectOnReplica(info({ noShopWrite: true, journal: true }))).toBe(false); // Corel
      expect(rejectOnReplica(info({ shopWrite: true }))).toBe(false);
      expect(rejectOnReplica(info({ write: false, noShopWrite: false }))).toBe(false);
    });
  });

  describe('iç istek başlıkları', () => {
    it('gizli değer JWT anahtarından türer ve dışarıdan tahmin edilemez', () => {
      const s = replaySecret('jwt-secret');
      expect(s).toHaveLength(64);
      expect(isReplaySecret(s, s)).toBe(true);
      expect(isReplaySecret(replaySecret('baska'), s)).toBe(false);
      expect(isReplaySecret(undefined, s)).toBe(false);
    });

    it('JSON üst bilgisi base64url ile gider gelir; bozuksa yok sayılır', () => {
      const v = { clientIds: [{ table: 'quotes', id: 'x' }], docNos: { quotes: 'TKF-2026-0001' } };
      expect(decodeHeaderJson(encodeHeaderJson(v))).toEqual(v);
      expect(decodeHeaderJson('%%%')).toBeUndefined();
    });
  });

  describe('uzun işlemler', () => {
    const uuid = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
    const listen = (app: express.Express) =>
      new Promise<{ url: string; close: () => void }>((resolve) => {
        const server = app.listen(0, '127.0.0.1', () =>
          resolve({ url: `http://127.0.0.1:${(server.address() as { port: number }).port}`, close: () => server.close() }),
        );
      });

    it('yüzlerce kaydın kimliği ve asıl gövde eksiksiz ulaşır (başlığa sığmazdı)', async () => {
      const app = express();
      app.use((_req, _res, next) => ShopContext.run({}, next));
      app.use(syncReplayMiddleware('gizli'));
      app.use(express.json());
      app.use((req, res) => {
        const replay = ShopContext.current()?.sync?.replay;
        res.json({ body: req.body, ids: replay?.clientIds.quote_items?.length ?? null, no: replay?.docNos.quotes ?? null });
      });
      const s = await listen(app);
      const clientIds = Array.from({ length: 1500 }, (_, i) => ({ table: 'quote_items', id: uuid(i) }));
      const send = (secret: string) =>
        fetch(`${s.url}/v1/quotes`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Sync-Replay': secret },
          body: JSON.stringify({ meta: { replicaId: 'r', actor: 'user', clientIds, docNos: { quotes: 'TKF-2026-0042' } }, body: { a: 1 } }),
        });
      try {
        await expect((await send('gizli')).json()).resolves.toEqual({ body: { a: 1 }, ids: 1500, no: 'TKF-2026-0042' });
        // Gizli değer yanlışsa: gövde açılmaz, bağlam yazılmaz (dışarıdan kimlik ya da tarih verilemez).
        clientIds.length = 1;
        await expect((await send('yanlis')).json()).resolves.toMatchObject({ body: { meta: { replicaId: 'r' } }, ids: null, no: null });
      } finally {
        s.close();
      }
    });

    it('yanıt başlığı sınırı aşmaz; her tablonun ilk kaydı ve belge numarası kalır', () => {
      const inserted = [{ table: 'quotes', id: uuid(0) }, ...Array.from({ length: 1500 }, (_, i) => ({ table: 'quote_items', id: uuid(i) }))];
      const h = encodeResultHeader({ inserted, docNos: { quotes: 'TKF-2026-0042', material_plates: 'X-000001,'.repeat(2000) } });
      expect(h.length).toBeLessThanOrEqual(8 * 1024);
      expect(decodeHeaderJson(h)).toEqual({
        inserted: [inserted[0], inserted[1]],
        docNos: { quotes: 'TKF-2026-0042' },
        truncated: true,
      });
      const small = { inserted: inserted.slice(0, 3), docNos: { quotes: 'T' } };
      expect(decodeHeaderJson(encodeResultHeader(small))).toEqual(small);
    });
  });

  describe('push ön denetimi', () => {
    const replica = { id: 'r1', name: 'Dükkân PC', shopIds: ['0f8fad5b-d9cb-469f-a165-70867728950e'] };
    const service = new SyncPushService(
      { signAsync: jest.fn() } as never,
      { touch: jest.fn() } as never,
      { query: jest.fn(async () => []) } as never,
      { get: (k: string) => (k === 'jwt' ? { accessSecret: 's' } : undefined) } as never,
    );
    const base = {
      opId: 'op-12345678',
      actor: 'user' as const,
      userId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
      shopId: replica.shopIds[0],
      method: 'POST',
      path: '/v1/customers',
      body: { name: 'X' },
      occurredAt: '2026-10-21T10:00:00Z',
    };

    it('yönetim, oturum ve eşitleme yolları aktarılamaz', async () => {
      for (const path of ['/v1/users', '/v1/shops/abc/members', '/v1/auth/login', '/v1/sync/push', '/v1/backups/restore', '/v1/system/sync']) {
        const [r] = await service.push(replica as never, [{ ...base, path }]);
        expect(r.outcome).toBe('rejected');
      }
    });

    it('sistem sahibinin platform yönetimi, kayıt, önbellek ve kur uçları da aktarılamaz', async () => {
      for (const path of ['/v1/platform/businesses/x', '/v1/registration', '/v1/system/cache/flush', '/v1/exchange-rates']) {
        const [r] = await service.push(replica as never, [{ ...base, method: 'PATCH', path }]);
        expect(r.outcome).toBe('rejected');
      }
    });

    it('Corel işlemi yalnız Corel uçlarına gider', async () => {
      const [r] = await service.push(replica as never, [{ ...base, actor: 'corel', path: '/v1/customers' }]);
      expect(r).toMatchObject({ outcome: 'rejected' });
      expect(r.error).toContain('Corel');
    });

    it('yerel sunucunun yetkili olmadığı dükkân reddedilir', async () => {
      const [r] = await service.push(replica as never, [
        { ...base, shopId: '9b2f5a3e-1111-4c4c-8a8a-000000000000' },
      ]);
      expect(r).toMatchObject({ outcome: 'rejected', httpStatus: 403 });
    });

    it('merkezde olmayan kullanıcının işlemi reddedilir', async () => {
      const [r] = await service.push(replica as never, [base]);
      expect(r).toMatchObject({ outcome: 'rejected', httpStatus: 401 });
    });

    it('bozuk işlem kimliği ve yol reddedilir', async () => {
      const [a, b] = await service.push(replica as never, [
        { ...base, opId: 'kisa' },
        { ...base, path: '/v1/../v1/users' },
      ]);
      expect(a.outcome).toBe('rejected');
      expect(b.outcome).toBe('rejected');
    });
  });

  describe('ShopContext.now / preferredDocNo', () => {
    it('tek işlemde art arda alınan anlar sırasını korur (kuyruktaki işler yereldeki sırayla kalsın)', () => {
      const at = new Date('2026-10-18T14:00:00.000Z');
      ShopContext.run({ sync: { replay: { replicaId: 'r', actor: 'user', occurredAt: at, clientIds: {}, docNos: {} } } }, () => {
        const times = Array.from({ length: 5 }, () => ShopContext.now().getTime());
        expect(times[0]).toBe(at.getTime());
        expect(new Set(times).size).toBe(5);
        expect([...times].sort((a, b) => a - b)).toEqual(times);
        expect(times[4] - times[0]).toBeLessThan(1000);
      });
    });

    it('yeniden oynatmada işlemin asıl zamanını ve numarasını verir', () => {
      const when = new Date('2026-10-20T08:30:00Z');
      ShopContext.run(
        { sync: { replay: { replicaId: 'r', actor: 'user', occurredAt: when, clientIds: {}, docNos: { quotes: 'TKF-2026-0042' } } } },
        () => {
          expect(ShopContext.now().toISOString()).toBe(when.toISOString());
          expect(ShopContext.preferredDocNo('quotes')).toBe('TKF-2026-0042');
          expect(ShopContext.preferredDocNo('shop_transfers')).toBeUndefined();
        },
      );
      ShopContext.run({}, () => {
        // Yeniden oynatma dışında: saklanan değer yok, not alma da sessizce geçer.
        ShopContext.noteKept('x', ['a']);
        expect(ShopContext.takeKept('x', 1)).toEqual([]);
        expect(Math.abs(ShopContext.now().getTime() - Date.now())).toBeLessThan(1000);
      });
    });
  });
});
