import { BadRequestException, ConflictException } from '@nestjs/common';
import { LegalService, hasUnfilledTemplate } from './legal.service';
import { LEGAL_TEMPLATES } from './legal-templates';

type Doc = { id: string; kind: string; version: number; title: string; body: string; required: boolean; status: string; publishedAt: Date | null };
const doc = (o: Partial<Doc>): Doc => ({ id: 'd1', kind: 'terms', version: 1, title: 'Şartlar', body: 'x'.repeat(30), required: true, status: 'published', publishedAt: new Date(), ...o });

function build(docs: Doc[], acceptances: Record<string, unknown>[] = [], onWrite?: (docs: Doc[]) => void) {
  const saved: Record<string, unknown>[] = [];
  const docsRepo = {
    find: jest.fn(({ where }: { where?: { status?: string } } = {}) =>
      Promise.resolve(docs.filter((d) => !where?.status || d.status === where.status).sort((a, b) => b.version - a.version)),
    ),
    findOne: jest.fn(({ where }: { where: { id: string } }) => Promise.resolve(docs.find((d) => d.id === where.id) ?? null)),
    count: jest.fn(() => Promise.resolve(docs.length)),
    save: jest.fn((d: Doc) => Promise.resolve(d)),
    // Koşul yazma anında aranır: `onWrite` araya giren başka bir isteği taklit eder.
    update: jest.fn(({ id, status }: { id: string; status?: string }, patch: Partial<Doc>) => {
      onWrite?.(docs);
      const d = docs.find((x) => x.id === id && (!status || x.status === status));
      if (d) Object.assign(d, patch);
      return Promise.resolve({ affected: d ? 1 : 0 });
    }),
    delete: jest.fn(({ id, status }: { id: string; status?: string }) => {
      onWrite?.(docs);
      const i = docs.findIndex((x) => x.id === id && (!status || x.status === status));
      if (i >= 0) docs.splice(i, 1);
      return Promise.resolve({ affected: i >= 0 ? 1 : 0 });
    }),
    create: (x: unknown) => x,
  };
  const acceptsRepo = {
    find: jest.fn(() => Promise.resolve(acceptances)),
    create: (x: Record<string, unknown>) => x,
    save: jest.fn((x: Record<string, unknown>) => (saved.push(x), Promise.resolve(x))),
  };
  const audit = { record: jest.fn(() => Promise.resolve()) };
  const ds = { transaction: jest.fn((cb: (m: unknown) => Promise<unknown>) => cb({ update: jest.fn(), query: jest.fn(), findOne: (_e: unknown, o: never) => docsRepo.findOne(o), getRepository: () => acceptsRepo })) };
  const service = new LegalService(docsRepo as never, acceptsRepo as never, ds as never, audit as never);
  return { service, saved, audit };
}

describe('LegalService', () => {
  it('örnek şablonlar olduğu gibi yayımlanamaz (not ve boş alan engeli)', async () => {
    expect(LEGAL_TEMPLATES.every((t) => hasUnfilledTemplate(t.body))).toBe(true);
    expect(hasUnfilledTemplate('Hazır metin. Başvuru: destek@firma.com')).toBe(false);
    const { service } = build([doc({ id: 'x', status: 'draft', body: LEGAL_TEMPLATES[1].body })]);
    await expect(service.publish('x')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('yalnız taslak yayımlanır / düzenlenir; yayımlanmış metin değişmez', async () => {
    const { service } = build([doc({ id: 'p' })]);
    await expect(service.publish('p')).rejects.toBeInstanceOf(ConflictException);
    await expect(service.updateDraft('p', { body: 'yeni' })).rejects.toBeInstanceOf(ConflictException);
  });

  it('taslak kaydedilirken ya da silinirken yayımlanırsa yayımlanan metin değişmez ve silinmez', async () => {
    const yayimla = (docs: Doc[]) => { docs[0].status = 'published'; };
    const docs = [doc({ id: 't', status: 'draft', body: 'onaylanan metin' })];
    await expect(build(docs, [], yayimla).service.updateDraft('t', { body: 'sonradan' })).rejects.toBeInstanceOf(ConflictException);
    expect(docs[0].body).toBe('onaylanan metin');
    docs[0].status = 'draft';
    await expect(build(docs, [], yayimla).service.deleteDraft('t')).rejects.toBeInstanceOf(ConflictException);
    expect(docs).toHaveLength(1);
  });

  it('en son yayımlanan sürüm geçerli; yeni sürüm gelince kullanıcıdan yeniden onay istenir', async () => {
    const v1 = doc({ id: 'v1', version: 1, status: 'retired' });
    const v2 = doc({ id: 'v2', version: 2 });
    const { service } = build([v1, v2], [{ userId: 'u', documentId: 'v1', revokedAt: null }]);
    const st = await service.statusFor('u');
    expect(st.pending.map((d) => d.id)).toEqual(['v2']);
  });

  it('kabul kaydına kullanıcı, sürüm ve IP yazılır; ikinci kabul tekrarlanmaz', async () => {
    const { service, saved } = build([doc({ id: 'v2', version: 2 })]);
    await service.accept('u', ['v2'], 'gate', '1.2.3.4');
    expect(saved[0]).toMatchObject({ userId: 'u', documentId: 'v2', version: 2, kind: 'terms', ip: '1.2.3.4', source: 'gate' });
    const again = build([doc({ id: 'v2', version: 2 })], [{ userId: 'u', documentId: 'v2', revokedAt: null }]);
    expect((await again.service.accept('u', ['v2'], 'gate')).accepted).toBe(0);
  });

  it('güncel olmayan (emekli) sürüm kabul edilemez', async () => {
    const { service } = build([doc({ id: 'old', status: 'retired' })]);
    await expect(service.accept('u', ['old'], 'gate')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('kayıtta zorunlu metinler işaretli olmalı; isteğe bağlı olanlar şart değil', async () => {
    const { service } = build([doc({ id: 'a' }), doc({ id: 'm', kind: 'marketing', required: false })]);
    await expect(service.assertRegistrationAccepted([])).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.assertRegistrationAccepted(['a'])).resolves.toBeUndefined();
  });

  it('zorunlu metin rıza yoluyla geri alınamaz', async () => {
    const { service } = build([doc({ id: 'a' })]);
    await expect(service.setConsent('u', 'terms', false)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('örnek şablonlar: işletmeye koşullar + veri işleme + aydınlatma, müşteriye ayrı metin (açık rıza/çerez/pazarlama yok)', () => {
    expect(LEGAL_TEMPLATES.map((t) => t.kind).sort()).toEqual(['customer', 'dpa', 'privacy', 'terms']);
    const body = (k: string) => LEGAL_TEMPLATES.find((t) => t.kind === k)!.body;
    expect(body('terms')).toMatch(/fatura, perakende satış fişi/);
    expect(body('terms')).toMatch(/mali değeri yoktur/);
    expect(body('terms')).toMatch(/olduğu gibi/);
    expect(body('terms')).toMatch(/Kast ve ağır kusur/);
    expect(body('terms')).toMatch(/tüketici sıfatıyla/);
    expect(body('dpa')).toMatch(/VERİ İŞLEYENDİR/);
    expect(body('customer')).toMatch(/taraf, aracı ya da kefil değildir/);
    for (const t of LEGAL_TEMPLATES) {
      expect(t.body).toMatch(/hukuki danışmanlık değildir/);
      expect(hasUnfilledTemplate(t.body)).toBe(true);
    }
  });

  it('metinler hesap türüne göre ayrılır: işletme müşteri metnini, müşteri işletme metinlerini görmez', async () => {
    const docs = [
      doc({ id: 't', kind: 'terms' }),
      doc({ id: 'c', kind: 'customer' }),
      doc({ id: 'm', kind: 'marketing', required: false }),
    ];
    const { service } = build(docs);
    expect((await service.statusFor('u', 'business')).pending.map((d) => d.id)).toEqual(['t']);
    expect((await service.statusFor('u', 'customer')).pending.map((d) => d.id)).toEqual(['c']);
    expect((await service.statusFor('u', 'customer')).optional.map((d) => d.id)).toEqual(['m']);
    await expect(service.assertRegistrationAccepted(['c'], 'customer')).resolves.toBeUndefined();
    await expect(service.assertRegistrationAccepted(['c'], 'business')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('yayımlanmış zorunlu metin yoksa kayıtta kabul istenmez (kapı yalnız sistem sahibi yayımlayınca çalışır)', async () => {
    const { service } = build([doc({ id: 'd', status: 'draft' })]);
    await expect(service.assertRegistrationAccepted([])).resolves.toBeUndefined();
    expect((await service.statusFor('u')).pending).toEqual([]);
  });
});
