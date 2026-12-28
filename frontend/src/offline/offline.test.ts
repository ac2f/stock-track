import { beforeEach, describe, expect, it } from 'vitest';
import { cacheSearch } from './cache';
import { enqueue, flush, listOps, removeOp, type OutboxOp } from './outbox';
import { queueRule, dropStaleSeen, stampMoment } from './policy';
import { rememberTempId, resolveBody, resolveTempIds } from './tempIds';

const T = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const REAL = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const op = (id: string, o: Partial<OutboxOp>): OutboxOp => ({
  id, userId: 'u', shopId: 's', method: 'post', url: '/customers', label: 'x', createdAt: Number(id), status: 'pending', attempts: 0, ...o,
});

describe('çevrimdışı kuyruk', () => {
  beforeEach(async () => {
    for (const o of await listOps('u')) await removeOp(o.id);
  });

  it('geçici kimlik bağlı işlemde ve sonradan giden istekte gerçeğine çevrilir', async () => {
    await enqueue(op('1', { tempId: T, body: { name: 'A' } }));
    await enqueue(op('2', { url: `/customers/${T}/payments`, body: { amount: 5 } }));
    const urls: string[] = [];
    await flush('u', async (o) => {
      urls.push(o.url);
      return { ok: true, data: { id: REAL } };
    });
    expect(urls).toEqual(['/customers', `/customers/${REAL}/payments`]);
    // Eşzamanlama bittikten sonra açık formda kalan kimlik.
    expect(resolveTempIds(`/customers/${T}/payments`)).toBe(`/customers/${REAL}/payments`);
    expect(resolveBody({ buyerCustomerId: T, items: [] })).toEqual({ buyerCustomerId: REAL, items: [] });
  });

  it('kayıt gönderilip sekme kapanırsa bağlı işlem geçici kimlikle kalmaz', async () => {
    await enqueue(op('1', { tempId: T }));
    await enqueue(op('2', { url: `/customers/${T}/payments` }));
    // İkinci gönderimde bağlantı kopar: bu ana kadar bağlı işlem kalıcı olarak çevrilmiş olmalı.
    await flush('u', async (o) => (o.id === '1' ? { ok: true, data: { id: REAL } } : { ok: false, offline: true }));
    expect((await listOps('u')).map((o) => o.url)).toEqual([`/customers/${REAL}/payments`]);
  });

  it('dosya gövdesine dokunulmaz', () => {
    rememberTempId(T, REAL);
    const f = new Blob(['x']);
    expect(resolveBody(f)).toBe(f);
  });

  it('işlem yapıldığı anı taşır; verilen tarih değişmez', () => {
    const now = new Date('2026-12-25T15:00:00Z');
    const status = queueRule('patch', `/processing/${T}/status`)!;
    expect(stampMoment(status, { status: 'completed' }, now)).toEqual({ status: 'completed', completedAt: now.toISOString() });
    expect(stampMoment(status, { status: 'in_progress' }, now)).toEqual({ status: 'in_progress' });
    const pay = queueRule('post', `/customers/${T}/payments`)!;
    expect(stampMoment(pay, { amount: 1, paymentDate: '2026-12-20' }, now)).toEqual({ amount: 1, paymentDate: '2026-12-20' });
    expect(queueRule('post', `/customers/${T}/settle`)?.moment).toBe('paymentDate');
    // Borç kapatma: para alınmıştır, bakiye bu arada değişse de sunucu geri çevirmesin.
    expect(stampMoment(pay, { amount: 1, expectedBalance: 5, paymentDate: '2026-12-20' }, now)).toEqual({ amount: 1, expectedBalance: 5, paymentDate: '2026-12-20', collectedOffline: true });
    expect(queueRule('patch', `/processing/${T}`)?.moment).toBeUndefined();
  });

  it('aynı teklife ikinci çevrimdışı işlem "gördüğüm kalem" izini taşımaz', () => {
    const url = `/quotes/${T}`;
    const body = { status: 'accepted', seenItemId: 'k' };
    const other = url.replace(/.$/, (c) => (c === '0' ? '1' : '0'));
    expect(dropStaleSeen(`${url}/status`, body, [])).toEqual(body);
    expect(dropStaleSeen(`${url}/status`, body, [{ method: 'patch', url: other }])).toEqual(body);
    expect(dropStaleSeen(`${url}/status`, body, [{ method: 'patch', url }])).toEqual({ status: 'accepted' });
    expect(dropStaleSeen(url, body, [{ method: 'patch', url }])).toEqual({ status: 'accepted' });
  });

  it('hiç liste görülmemişken çevrimdışı açılan müşteri aranınca bulunur', async () => {
    const found = await cacheSearch('u', 's', '/customers', { search: 'kesik', limit: 20 }, [{ id: T, name: 'Kesik Müşteri' }]);
    expect(found).toMatchObject({ items: [{ id: T }], meta: { total: 1 } });
    expect(await cacheSearch('u', 's', '/customers', { search: 'x', limit: 20 }, [])).toBeUndefined();
  });
});
