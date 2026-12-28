import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ChangeRequestAppliers } from './change-request-appliers';
import { ChangeRequest, ChangeRequestStatus } from './change-request.entity';
import { ChangeRequestsService, CONFLICT_CODE } from './change-requests.service';

/** Bellek içi sahte veri katmanı: talep tablosu + yönetici (EntityManager) + depo. */
function setup() {
  const rows: ChangeRequest[] = [];
  let seq = 0;
  const locks: unknown[] = [];
  const manager = {
    query: jest.fn(),
    findOne: (_e: unknown, o: { where: Partial<ChangeRequest>; lock?: unknown }) => {
      locks.push(o.lock);
      return Promise.resolve(
        rows.find((r) => Object.entries(o.where).every(([k, v]) => (r as unknown as Record<string, unknown>)[k] === v)) ?? null,
      );
    },
    create: (_e: unknown, d: Partial<ChangeRequest>) => ({ attachment: null, ...d }) as ChangeRequest,
    save: (r: ChangeRequest) => {
      if (!r.id) {
        r.id = `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;
        r.createdAt = new Date();
        rows.push(r);
      }
      r.updatedAt = new Date();
      return Promise.resolve(r);
    },
    createQueryBuilder: () => {
      const f: { id?: string; shopId?: string } = {};
      const qb = {
        where: (_s: string, p: { id: string }) => ((f.id = p.id), qb),
        andWhere: (_s: string, p: { shopId: string }) => ((f.shopId = p.shopId), qb),
        setLock: () => qb,
        addSelect: () => qb,
        getOne: () => Promise.resolve(rows.find((r) => r.id === f.id && (!f.shopId || r.shopId === f.shopId)) ?? null),
      };
      return qb;
    },
  };
  const repo = {
    findOne: (o: { where: { id: string; shopId?: string } }) =>
      Promise.resolve(rows.find((r) => r.id === o.where.id && (!o.where.shopId || r.shopId === o.where.shopId)) ?? null),
    find: () => Promise.resolve(rows.filter((r) => r.status === ChangeRequestStatus.PENDING)),
  };
  const dataSource = { transaction: (cb: (m: unknown) => unknown) => cb(manager), query: jest.fn() };
  const events = { emit: jest.fn() };
  const appliers = new ChangeRequestAppliers();
  const applied: string[] = [];
  const rejected: string[] = [];
  let conflicts: string[] = [];
  appliers.register('business_info', {
    conflicts: () => Promise.resolve(conflicts),
    apply: (cr) => {
      applied.push(cr.id);
      return Promise.resolve({ ok: true });
    },
    onReject: (cr) => {
      rejected.push(cr.id);
      return Promise.resolve();
    },
  });
  appliers.register('business_logo', { apply: () => Promise.resolve() });
  const svc = new ChangeRequestsService(repo as never, dataSource as never, appliers, events as never);
  return { svc, rows, locks, events, applied, rejected, setConflicts: (c: string[]) => (conflicts = c) };
}

const SHOP = '11111111-1111-4111-8111-111111111111';
const actor = { id: 'u1', name: 'Ali' };
const info = (name: string, snapName = 'Eski') => ({
  shopId: SHOP,
  type: 'business_info' as const,
  title: 'Bilgi',
  proposed: { profile: { name } },
  snapshot: { profile: { name: snapName } },
  actor,
  strategy: 'merge' as const,
});

describe('ChangeRequestsService', () => {
  it('talep açar, bildirim olayı yayar ve değişikliği UYGULAMAZ', async () => {
    const t = setup();
    const { request, created } = await t.svc.submit(info('Yeni'));
    expect(created).toBe(true);
    expect(request?.status).toBe('pending');
    expect(t.events.emit).toHaveBeenCalledWith('change-request.submitted', expect.objectContaining({ typeLabel: 'İşletme bilgileri' }));
    expect(t.applied).toHaveLength(0);
  });

  it('aynı türde ikinci bekleyen talep açılmaz: alanlar birleşir, ilk anlık görüntü korunur', async () => {
    const t = setup();
    await t.svc.submit(info('Yeni'));
    const second = await t.svc.submit({
      ...info('x'),
      proposed: { profile: { phone: '555' } },
      snapshot: { profile: { phone: '111' } },
    });
    expect(second.created).toBe(false);
    expect(t.rows).toHaveLength(1);
    expect(t.rows[0].proposed).toEqual({ profile: { name: 'Yeni', phone: '555' } });
    expect(t.rows[0].snapshot).toEqual({ profile: { name: 'Eski', phone: '111' } });
  });

  it('öneri mevcut bilgiyle aynıysa talep açılmaz', async () => {
    const t = setup();
    const r = await t.svc.submit(info('Eski', 'Eski'));
    expect(r.request).toBeNull();
    expect(t.rows).toHaveLength(0);
  });

  it('bekleyen talepte eski değere dönülürse talep geri çekilmiş sayılır', async () => {
    const t = setup();
    await t.svc.submit(info('Yeni'));
    const r = await t.svc.submit(info('Eski', 'Eski'));
    expect(r.request).toBeNull();
    expect(t.rows[0].status).toBe(ChangeRequestStatus.CANCELLED);
  });

  it('logo talebi (replace) bekleyenin yerini alır', async () => {
    const t = setup();
    const base = { shopId: SHOP, type: 'business_logo' as const, title: 'Logo', proposed: {}, snapshot: {}, actor, strategy: 'replace' as const };
    await t.svc.submit({ ...base, attachment: Buffer.from('a'), attachmentType: 'image/png' });
    await t.svc.submit({ ...base, attachment: Buffer.from('bb'), attachmentType: 'image/png' });
    expect(t.rows).toHaveLength(1);
    expect(t.rows[0].attachment?.toString()).toBe('bb');
  });

  it('onay: uygular, kararı yazar, eki siler', async () => {
    const t = setup();
    const { request } = await t.svc.submit(info('Yeni'));
    const v = await t.svc.approve(request!.id, { id: 'o1', name: 'Sahip' }, { note: 'tamam' });
    expect(v.status).toBe('approved');
    expect(t.applied).toEqual([request!.id]);
    expect(t.events.emit).toHaveBeenCalledWith('change-request.decided', expect.objectContaining({ status: 'approved' }));
  });

  it('ekranda görülenden beri değiştirilen talep, "yine de uygula" ile bile onaylanmaz', async () => {
    const t = setup();
    const { request } = await t.svc.submit(info('Yeni'));
    const seenUpdatedAt = new Date(new Date(request!.updatedAt).getTime() - 5).toISOString();
    await expect(t.svc.approve(request!.id, actor, { seenUpdatedAt, force: true })).rejects.toBeInstanceOf(ConflictException);
    expect(t.applied).toEqual([]);
    await t.svc.approve(request!.id, actor, { seenUpdatedAt: request!.updatedAt });
    expect(t.applied).toEqual([request!.id]);
  });

  it('bekleyen talep kilitlenerek okunur (onaylanmakta olan talebin üstüne yazılmaz)', async () => {
    const t = setup();
    await t.svc.submit(info('Yeni'));
    expect(t.locks).toEqual([{ mode: 'pessimistic_write' }]);
  });

  it('ret: not zorunlu, hiçbir şey uygulanmaz', async () => {
    const t = setup();
    const { request } = await t.svc.submit(info('Yeni'));
    await expect(t.svc.reject(request!.id, actor, '  ')).rejects.toBeInstanceOf(BadRequestException);
    const v = await t.svc.reject(request!.id, { id: 'o1', name: 'Sahip' }, 'Uygun değil');
    expect(v.status).toBe('rejected');
    expect(v.decisionNote).toBe('Uygun değil');
    expect(t.applied).toHaveLength(0);
    expect(t.rejected).toEqual([request!.id]);
  });

  it('karara bağlanmış talep tekrar onaylanamaz', async () => {
    const t = setup();
    const { request } = await t.svc.submit(info('Yeni'));
    await t.svc.reject(request!.id, actor, 'Hayır');
    await expect(t.svc.approve(request!.id, actor)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('çakışma: veri talepten sonra değiştiyse force olmadan 409, force ile uygulanır', async () => {
    const t = setup();
    const { request } = await t.svc.submit(info('Yeni'));
    t.setConflicts(['"name" alanı değişmiş']);
    await expect(t.svc.approve(request!.id, actor)).rejects.toMatchObject({
      response: expect.objectContaining({ code: CONFLICT_CODE }),
    });
    expect(t.applied).toHaveLength(0);
    await expect(t.svc.approve(request!.id, actor)).rejects.toBeInstanceOf(ConflictException);
    const v = await t.svc.approve(request!.id, actor, { force: true });
    expect(v.status).toBe('approved');
    expect(t.applied).toHaveLength(1);
  });

  it('geri çekme: başka işletme bulamaz, çalışan başkasınınkini çekemez, açan/yönetici çeker', async () => {
    const t = setup();
    const { request } = await t.svc.submit(info('Yeni'));
    const id = request!.id;
    const other = '22222222-2222-4222-8222-222222222222';
    await expect(t.svc.cancel(id, other, { userId: 'u1', userName: 'Ali', seesAll: true })).rejects.toBeInstanceOf(NotFoundException);
    await expect(t.svc.cancel(id, SHOP, { userId: 'u2', userName: 'Veli', seesAll: false })).rejects.toBeInstanceOf(ForbiddenException);
    const v = await t.svc.cancel(id, SHOP, { userId: 'u1', userName: 'Ali', seesAll: false });
    expect(v.status).toBe('cancelled');
    expect(t.applied).toHaveLength(0);
  });

  it('işletme görünümü: çalışan başkasının talebini göremez', async () => {
    const t = setup();
    const { request } = await t.svc.submit(info('Yeni'));
    await expect(t.svc.getForShop(request!.id, SHOP, { userId: 'u2', seesAll: false })).rejects.toBeInstanceOf(NotFoundException);
    await expect(t.svc.getForShop(request!.id, SHOP, { userId: 'u2', seesAll: true })).resolves.toMatchObject({ id: request!.id });
    await expect(
      t.svc.getForShop(request!.id, '22222222-2222-4222-8222-222222222222', { userId: 'u1', seesAll: true }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
