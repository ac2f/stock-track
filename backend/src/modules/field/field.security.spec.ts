import 'reflect-metadata';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { METHOD_METADATA } from '@nestjs/common/constants';
import { RATE_LIMIT_KEY } from '../../common/cache/rate-limit';
import { ANY_SHOP_MEMBER_KEY, SHOP_ACCESS_KEY, SHOP_SCOPE_KEY } from '../../common/shop/shop-access.decorator';
import { ShopContext } from '../../common/shop/shop-context';
import { PRIMARY_ONLY_KEY } from '../sync/sync.decorators';
import type { ShopAccessInfo } from '../shops/shop-access.service';
import { FieldAppointmentsController } from './controllers/field-appointments.controller';
import { FieldFilesController } from './controllers/field-files.controller';
import { FieldStagesController } from './controllers/field-stages.controller';
import { FieldAppointment } from './entities/field-appointment.entity';
import { customerVisibility, FieldCustomerService } from './services/field-customer.service';
import { FieldAppointmentsService } from './services/field-appointments.service';
import { FieldFilesService } from './services/field-files.service';
import { JobStagesService } from './services/job-stages.service';
import { fullPermissions, noPermissions } from '../../common/shop/shop-permissions';

type Ctl = { prototype: Record<string, unknown> };
const handlers = (c: Ctl) =>
  Object.getOwnPropertyNames(c.prototype)
    .filter((k) => k !== 'constructor' && typeof c.prototype[k] === 'function' && Reflect.hasMetadata(METHOD_METADATA, c.prototype[k] as object))
    .map((k) => ({ key: k, fn: c.prototype[k] as object }));

const shop = (over: Partial<ShopAccessInfo> = {}): ShopAccessInfo =>
  ({ shopId: 'S', isOwner: false, isAdmin: false, permissions: fullPermissions(), ...over }) as ShopAccessInfo;

describe('saha uçlarının erişim kuralları', () => {
  it('ek/prova uçları yalnız merkezde çalışır ve yüklemeler hız sınırlıdır', () => {
    expect(Reflect.getMetadata(PRIMARY_ONLY_KEY, FieldFilesController)).toBe(true);
    expect(Reflect.getMetadata(ANY_SHOP_MEMBER_KEY, FieldFilesController)).toBe(true);
    const limited = handlers(FieldFilesController as unknown as Ctl).filter((h) => Reflect.getMetadata(RATE_LIMIT_KEY, h.fn)).map((h) => h.key);
    expect(limited.sort()).toEqual(['add', 'addProof']);
  });

  it('aşama uçlarının hepsi alan izni ister; liste düzenleme "ayarlar" yazma izni ister', () => {
    for (const h of handlers(FieldStagesController as unknown as Ctl)) {
      expect(Reflect.getMetadata(SHOP_ACCESS_KEY, h.fn)).toBeDefined();
    }
    const replace = handlers(FieldStagesController as unknown as Ctl).find((h) => h.key === 'replace')!;
    expect(Reflect.getMetadata(SHOP_ACCESS_KEY, replace.fn)).toEqual({ module: 'settings', level: 'write' });
  });

  it('randevu uçları iş kuyruğu alanına bağlıdır', () => {
    expect(Reflect.getMetadata(SHOP_SCOPE_KEY, FieldAppointmentsController)).toBe('processing');
  });
});

describe('ek dosya yetkisi (bağlı kaydın türüne göre)', () => {
  const svc = new FieldFilesService({} as never, {} as never);
  it('teklif ekini "teklifler" izni olmayan göremez; iş ekini "iş kuyruğu" izni olmayan göremez', async () => {
    const noQuotes = shop({ permissions: { ...fullPermissions(), quotes: { read: false, write: false } } });
    await expect(svc.listAttachments(noQuotes, 'quotes', 'q')).rejects.toBeInstanceOf(ForbiddenException);
    const noProc = shop({ permissions: noPermissions() });
    await expect(svc.listProofs(noProc, 'jobs', 'j')).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('okuma izni yazmaya yetmez', async () => {
    const ro = shop({ permissions: { ...noPermissions(), processing: { read: true, write: false } } });
    await expect(svc.addAttachment(ro, 'u', 'jobs', 'j', {}, false)).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('müşteri görünürlüğü SQL', () => {
  it('hesap kapsamı: hesabı, açık işletmeyi ve bağı açıkça bağlar; geri çekilen provayı listelemez', () => {
    const v = customerVisibility({ kind: 'account', accountId: 'A', name: 'x' });
    expect(v.params).toEqual(['A']);
    expect(v.proof).toContain('r.account_id = $1');
    expect(v.proof).toContain("s.status = 'active'");
    expect(v.job).toContain('l.account_id = $1');
  });
  it('portal kapsamı: müşteri kaydı ve dükkân bağlıdır, taslak teklif görünmez', () => {
    const v = customerVisibility({ kind: 'portal', customerId: 'C', shopId: 'S', name: 'x' });
    expect(v.params).toEqual(['C', 'S']);
    expect(v.proof).toContain('p.shop_id = $2');
    expect(v.proof).toContain('q.buyer_customer_id = $1');
    expect(v.proof).toContain("<> 'draft'");
    expect(v.job).toContain('j.customer_id = $1');
  });
});

describe('randevu düzenleme sınırı', () => {
  const appt = { id: 'a1', title: 'Montaj', assigneeIds: ['u1'], startsAt: new Date(), durationMinutes: 60, status: 'planned' } as FieldAppointment;
  const mk = (found: FieldAppointment | null) => {
    const qb = { where: () => qb, andWhere: () => qb, getMany: async () => [] };
    const repo = { findOne: jest.fn().mockResolvedValue(found), update: jest.fn(), softDelete: jest.fn(), createQueryBuilder: () => qb };
    const ds = { getRepository: () => repo, query: jest.fn().mockResolvedValue([]) };
    return { svc: new FieldAppointmentsService(ds as never, { record: jest.fn() } as never), repo };
  };

  it('atanmayan çalışan düzenleyemez', async () => {
    const { svc, repo } = mk(appt);
    await expect(svc.update(shop(), 'u2', 'a1', { note: 'x' })).rejects.toBeInstanceOf(ForbiddenException);
    expect(repo.update).not.toHaveBeenCalled();
  });
  it('atanan çalışan atamayı değiştiremez ve silemez; yönetici silebilir', async () => {
    const { svc } = mk(appt);
    await expect(svc.update(shop(), 'u1', 'a1', { assigneeIds: ['u2'] })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.remove(shop(), 'a1')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.remove(shop({ isAdmin: true }), 'a1')).resolves.toBeUndefined();
  });
  it('işten ayrılmış çalışan atanmışken randevu ertelenebilir; işletmede olmayan yeni kişi atanamaz', async () => {
    const { svc, repo } = mk(appt);
    const inShop = <T,>(fn: () => Promise<T>) => ShopContext.forShop('00000000-0000-4000-8000-000000000001', fn);
    await inShop(() => svc.update(shop({ isAdmin: true }), 'y', 'a1', { note: 'ertelendi', assigneeIds: ['u1'] }));
    expect(repo.update).toHaveBeenCalledWith({ id: 'a1' }, expect.objectContaining({ note: 'ertelendi', assigneeIds: ['u1'] }));
    await expect(inShop(() => svc.update(shop({ isAdmin: true }), 'y', 'a1', { assigneeIds: ['u1', 'u9'] }))).rejects.toThrow('çalışanı değil');
  });
  it('olmayan randevu 404', async () => {
    const { svc } = mk(null);
    await expect(svc.update(shop({ isAdmin: true }), 'u1', 'x', {})).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('aşama geçmişi', () => {
  it('aşama değişimi geçmişe nereden/nereye/kim ile yazılır; aynı aşamaya geçiş reddedilir', async () => {
    const saved: Record<string, unknown>[] = [];
    const updates: Record<string, unknown>[] = [];
    let taken = false;
    const job = { id: 'j1', stageId: 's1' };
    const stages = [
      { id: 's1', name: 'Tasarım', position: 0 },
      { id: 's2', name: 'Onay', position: 1 },
    ];
    const manager = {
      getRepository: (e: { name: string }) =>
        e.name === 'ProcessingJob'
          ? { update: async (_w: unknown, v: Record<string, unknown>) => (updates.push(v), { affected: taken ? 0 : 1 }) }
          : { create: (x: Record<string, unknown>) => x, save: async (x: Record<string, unknown>) => (saved.push(x), { ...x, id: 'h1' }) },
    };
    const qb = { where: () => qb, getOne: async () => job };
    const ds = {
      getRepository: () => ({ createQueryBuilder: () => qb, find: async () => stages }),
      transaction: async (fn: (m: unknown) => Promise<void>) => fn(manager),
    };
    const svc = new JobStagesService(ds as never, { record: jest.fn() } as never);
    await svc.setStage('j1', 's2', { id: 'u1', name: 'Ahmet' }, ' notum ');
    expect(updates[0]).toMatchObject({ stageId: 's2' });
    expect(saved[0]).toMatchObject({ jobId: 'j1', fromStageName: 'Tasarım', toStageName: 'Onay', changedByName: 'Ahmet', note: 'notum' });
    // Aynı anda ikinci basış: aşama okunduktan sonra değişmişse geçmişe ikinci kez yazılmaz.
    taken = true;
    await expect(svc.setStage('j1', 's2', { id: 'u1' })).rejects.toThrow('az önce');
    expect(saved).toHaveLength(1);
    job.stageId = 's2';
    await expect(svc.setStage('j1', 's2', { id: 'u1' })).rejects.toThrow('zaten');
  });
});

describe('prova: müşterinin yanıtı ezilmez', () => {
  it('okunduktan sonra onaylanan prova geri çekilmez', async () => {
    const update = jest.fn().mockResolvedValue({ affected: 0 });
    const qb = { where: () => qb, getOne: async () => ({ id: 'p1', jobId: 'j1', version: 1, status: 'pending' }) };
    const svc = new FieldFilesService({ getRepository: () => ({ createQueryBuilder: () => qb, update }) } as never, { record: jest.fn() } as never);
    await expect(svc.withdrawProof(shop(), 'p1')).rejects.toThrow('yanıt bekleyen');
    expect(update).toHaveBeenCalledWith({ id: 'p1', status: 'pending' }, { status: 'withdrawn' });
  });
});

describe('iptal edilen iş', () => {
  const scope = { kind: 'portal', customerId: 'c', shopId: 'S', name: 'Müşteri' } as never;

  it('aşaması değiştirilemez (müşteriye bildirim gitmesin)', async () => {
    const qb = { where: () => qb, getOne: async () => ({ id: 'j1', stageId: null, status: 'cancelled' }) };
    const transaction = jest.fn();
    const ds = { getRepository: () => ({ createQueryBuilder: () => qb, find: async () => [{ id: 's1', name: 'Tasarım', position: 0 }] }), transaction };
    const svc = new JobStagesService(ds as never, { record: jest.fn() } as never);
    await expect(svc.setStage('j1', 's1', { id: 'u1' })).rejects.toThrow('İptal edilen işin aşaması');
    await expect(svc.advance('j1', { id: 'u1' })).rejects.toThrow('İptal edilen işin aşaması');
    expect(transaction).not.toHaveBeenCalled();
  });

  it('bekleyen provası müşteriye sorulmaz ve sayılmaz', async () => {
    const sqls: string[] = [];
    const svc = new FieldCustomerService({ query: async (q: string) => (sqls.push(q), []), manager: {} } as never, {} as never, {} as never);
    await svc.listProofs(scope);
    await svc.pendingCount(scope);
    for (const q of sqls) expect(q).toContain("NOT (p.status = 'pending' AND COALESCE(j.status::text = 'cancelled', false))");
    expect(sqls).toHaveLength(2);
  });

  it('eski ekrandan gelen yanıt yazılmaz', async () => {
    const query = jest.fn(async () => [{ id: 'p1', version: 1, status: 'pending', job_id: 'j1', job_cancelled: true }]);
    const svc = new FieldCustomerService({ query, manager: { query: async () => [] } } as never, { record: jest.fn() } as never, { emit: jest.fn() } as never);
    await expect(svc.respond(scope, 'p1', 'approved', null, null)).rejects.toThrow('iptal edildiği için');
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('yeni prova eklenemez', async () => {
    let n = 0;
    const qb = { where: () => qb, getCount: async () => ((n += 1), 1) };
    const svc = new FieldFilesService({ getRepository: () => ({ createQueryBuilder: () => qb }) } as never, { record: jest.fn() } as never);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const file = { originalname: 'a.png', mimetype: 'image/png', size: png.length, buffer: png };
    await expect(svc.addProof(shop(), 'u', 'jobs', 'j1', file as never, {})).rejects.toThrow('İptal edilen işe prova');
    expect(n).toBe(2);
  });
});
