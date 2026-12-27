import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ShowcaseLimitException } from '../licensing/limits.service';
import { ShowcaseService } from './showcase.service';
import { PHOTO_MAX_COUNT } from './showcase.util';

const SHOP = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]);
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(40)]);

interface W {
  taken: string[];
  profile: Record<string, unknown> | null;
  photoCount: number;
  slotError: boolean;
  itemRow: Record<string, unknown> | null;
}

function build(w: Partial<W> = {}) {
  const world: W = { taken: [], profile: null, photoCount: 0, slotError: false, itemRow: null, ...w };
  const log: { sql: string; params: unknown[] }[] = [];
  const profile = () => world.profile ?? { id: 'p1', shop_id: SHOP, slug: 'oz-tabela', is_public: false, contact_show: {}, moderation_hidden: false, reviews_enabled: true, can_review: true };
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    log.push({ sql: s, params });
    if (/^SELECT \* FROM shop_profiles WHERE shop_id/.test(s)) return world.profile ? [world.profile] : [];
    if (/^SELECT name FROM shops WHERE id/.test(s)) return [{ name: 'Öz Tabela' }];
    if (/^SELECT 1 FROM shop_profiles WHERE slug/.test(s)) return world.taken.includes(params[0] as string) ? [{ '?column?': 1 }] : [];
    if (/^INSERT INTO shop_profiles/.test(s)) {
      world.profile = { id: 'p1', shop_id: SHOP, slug: params[1], is_public: false, contact_show: {}, moderation_hidden: false, reviews_enabled: true, can_review: true };
      return [];
    }
    if (/SELECT id FROM shop_profiles WHERE shop_id = \$1 FOR UPDATE/.test(s)) return [{ id: 'p1' }];
    if (/COUNT\(\*\) AS n, MAX\(sort_order\)/.test(s)) return [{ n: String(world.photoCount), max: 2 }];
    if (/^INSERT INTO shop_profile_photos/.test(s)) return [{ id: 'ph1' }];
    if (/^INSERT INTO shop_showcase_items/.test(s)) return [{ id: 'it1' }];
    if (/FROM shop_showcase_items i WHERE i\.shop_id = \$1 AND i\.deleted_at IS NULL ORDER BY/.test(s)) {
      return [{ id: 'it1', kind: 'profile', title: null, body: null, image_mime: null, is_active: true, ends_at: null, created_at: new Date(), live: true }];
    }
    if (/FOR UPDATE/.test(s) && /shop_showcase_items/.test(s)) return world.itemRow ? [world.itemRow] : [];
    return [];
  });
  const ds = { query, transaction: async (fn: (m: unknown) => unknown) => fn({ query }) };
  const limits = { assertShowcaseSlot: jest.fn(async () => { log.push({ sql: 'ASSERT_SLOT', params: [] }); if (world.slotError) throw new ShowcaseLimitException(1, 1); }), showcaseSlots: jest.fn(async () => ({ limit: 1, used: 0, remaining: 1 })) };
  const flags = { get: async () => ({ showcaseEnabled: true, reviewsEnabled: true }) };
  void profile;
  return { svc: new ShowcaseService(ds as never, limits as never, flags as never), log, limits, world };
}

describe('profil ve kısa ad', () => {
  it('ilk erişimde dükkân adından kısa ad üretir; alınmışsa ad-2, ad-3 dener; profil KAPALI başlar', async () => {
    const { svc, log, world } = build({ taken: ['oz-tabela', 'oz-tabela-2'] });
    const p = await svc.ensureProfile(SHOP);
    expect(p.slug).toBe('oz-tabela-3');
    const ins = log.find((l) => /^INSERT INTO shop_profiles/.test(l.sql))!;
    expect(ins.sql).not.toMatch(/is_public/); // öntanımlı (false) sütun varsayılanından gelir
    expect(world.profile?.is_public).toBe(false);
  });

  it('kısa ad değişikliği: geçersiz → 400, başka işletmede kullanılıyor → 409', async () => {
    const a = build({ profile: { id: 'p1', shop_id: SHOP, slug: 'oz', contact_show: {} } });
    await expect(a.svc.updateProfile(SHOP, { slug: 'Büyük Harf' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(a.svc.updateProfile(SHOP, { slug: 'api' })).rejects.toThrow(/ayrılmış/);
    const b = build({ profile: { id: 'p1', shop_id: SHOP, slug: 'oz', contact_show: {} }, taken: ['baskasi'] });
    await expect(b.svc.updateProfile(SHOP, { slug: 'baskasi' })).rejects.toBeInstanceOf(ConflictException);
  });

  it('sistem sahibi yayından kaldırdıysa işletme profili yeniden açamaz', async () => {
    const { svc } = build({ profile: { id: 'p1', shop_id: SHOP, slug: 'oz', moderation_hidden: true, moderation_note: 'uygunsuz', contact_show: {} } });
    await expect(svc.updateProfile(SHOP, { isPublic: true })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.updateProfile(SHOP, { isPublic: true })).rejects.toThrow(/uygunsuz/);
  });

  it('saatler ve WhatsApp doğrulanır; iletişim seçimi yalnız boolean olarak yazılır', async () => {
    const { svc, log } = build({ profile: { id: 'p1', shop_id: SHOP, slug: 'oz', contact_show: {} } });
    await expect(svc.updateProfile(SHOP, { hours: [{ closed: false, open: '09:00', close: '18:00' }] })).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.updateProfile(SHOP, { whatsapp: 'abc' })).rejects.toBeInstanceOf(BadRequestException);
    await svc.updateProfile(SHOP, { contactShow: { phone: true, whatsapp: 'evet' as never, website: undefined, extra: 1 } as never });
    const up = log.find((l) => /^UPDATE shop_profiles SET/.test(l.sql))!;
    expect(JSON.parse(up.params[1] as string)).toEqual({ phone: true, whatsapp: false, website: false });
  });

  it('güncelleme her zaman shop_id koşulludur (başka dükkânın profili yazılamaz)', async () => {
    const { svc, log } = build({ profile: { id: 'p1', shop_id: SHOP, slug: 'oz', contact_show: {} } });
    await svc.updateProfile(SHOP, { intro: 'merhaba', isPublic: true, reviewsEnabled: false });
    const up = log.find((l) => /^UPDATE shop_profiles SET/.test(l.sql))!;
    expect(up.sql).toMatch(/WHERE shop_id = \$1/);
    expect(up.params[0]).toBe(SHOP);
  });
});

describe('fotoğraflar', () => {
  it('PDF, bozuk içerik ve boş dosya reddedilir; uzantıya/istemci türüne güvenilmez', async () => {
    const { svc } = build({ profile: { id: 'p1', shop_id: SHOP, slug: 'oz', contact_show: {} } });
    await expect(svc.addPhoto(SHOP, { buffer: PDF, originalname: 'x.png' })).rejects.toThrow(/fotoğraf/i);
    await expect(svc.addPhoto(SHOP, { buffer: Buffer.from('<svg onload=alert(1)>'.padEnd(40, ' ')), originalname: 'x.png' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.addPhoto(SHOP, undefined)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('geçerli görüntü eklenir; adet sınırı dolunca 409', async () => {
    const ok = build({ profile: { id: 'p1', shop_id: SHOP, slug: 'oz', contact_show: {} }, photoCount: PHOTO_MAX_COUNT - 1 });
    await expect(ok.svc.addPhoto(SHOP, { buffer: PNG, originalname: 'a.png' })).resolves.toMatchObject({ id: 'ph1' });
    const full = build({ profile: { id: 'p1', shop_id: SHOP, slug: 'oz', contact_show: {} }, photoCount: PHOTO_MAX_COUNT });
    await expect(full.svc.addPhoto(SHOP, { buffer: PNG, originalname: 'a.png' })).rejects.toBeInstanceOf(ConflictException);
  });

  it('boyut sınırı aşılırsa reddedilir', async () => {
    const { svc } = build({ profile: { id: 'p1', shop_id: SHOP, slug: 'oz', contact_show: {} } });
    const big = Buffer.concat([PNG, Buffer.alloc(3 * 1024 * 1024)]);
    await expect(svc.addPhoto(SHOP, { buffer: big, originalname: 'b.png' })).rejects.toThrow(/MB/);
  });

  it('silme ve görüntüleme dükkâna bağlıdır (başka dükkânın fotoğrafı 404)', async () => {
    const { svc, log } = build({ profile: { id: 'p1', shop_id: SHOP, slug: 'oz', contact_show: {} } });
    await expect(svc.removePhoto(SHOP, 'x')).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.photoOf(SHOP, 'x')).rejects.toBeInstanceOf(NotFoundException);
    for (const l of log.filter((x) => /shop_profile_photos/.test(x.sql) && /^(UPDATE|SELECT mime)/.test(x.sql))) expect(l.sql).toMatch(/shop_id = \$2/);
  });
});

describe('öne çıkarma', () => {
  const profile = { id: 'p1', shop_id: SHOP, slug: 'oz', contact_show: {} };

  it('hak denetimi ekleme işleminin içinde ve eklemeden ÖNCE yapılır', async () => {
    const { svc, log, limits } = build({ profile });
    await svc.createFeatured(SHOP, USER, { kind: 'profile' });
    expect(limits.assertShowcaseSlot).toHaveBeenCalledWith(expect.anything(), SHOP);
    const insAt = log.findIndex((l) => /^INSERT INTO shop_showcase_items/.test(l.sql));
    expect(insAt).toBeGreaterThanOrEqual(0);
    expect(log.findIndex((l) => l.sql === 'ASSERT_SLOT')).toBeGreaterThanOrEqual(0);
    expect(log.findIndex((l) => l.sql === 'ASSERT_SLOT')).toBeLessThan(insAt);
  });

  it('limit doluysa SHOWCASE_LIMIT 409 döner ve hiçbir şey eklenmez', async () => {
    const { svc, log } = build({ profile, slotError: true });
    const err = await svc.createFeatured(SHOP, USER, { kind: 'profile' }).catch((e) => e);
    expect(err).toBeInstanceOf(ShowcaseLimitException);
    expect(err.getStatus()).toBe(409);
    expect(err.getResponse()).toMatchObject({ code: 'SHOWCASE_LIMIT' });
    expect(log.some((l) => /^INSERT INTO shop_showcase_items/.test(l.sql))).toBe(false);
  });

  it('kart türünde başlık zorunlu; bitiş tarihi gelecekte ve en çok bir yıl sonrası olmalı', async () => {
    const { svc } = build({ profile });
    await expect(svc.createFeatured(SHOP, USER, { kind: 'card', title: 'ab' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.createFeatured(SHOP, USER, { kind: 'profile', endsAt: new Date(Date.now() - 1000).toISOString() })).rejects.toThrow(/gelecekte/);
    await expect(svc.createFeatured(SHOP, USER, { kind: 'profile', endsAt: new Date(Date.now() + 400 * 86400000).toISOString() })).rejects.toThrow(/bir yıl/);
    await expect(svc.createFeatured(SHOP, USER, { kind: 'card', title: 'Yeni ürün', endsAt: new Date(Date.now() + 86400000).toISOString() })).resolves.toBeDefined();
  });

  it('başka dükkânın öğesi güncellenemez/silinemez (404)', async () => {
    const { svc } = build({ profile, itemRow: null });
    await expect(svc.updateFeatured(SHOP, 'zzz', { title: 'x' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.removeFeatured(SHOP, 'zzz')).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.removeReply(SHOP, 'zzz')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('pasif öğeyi yeniden etkinleştirmek yeni hak harcar: limit denetlenir; metin düzenlemesi harcamaz', async () => {
    const inactive = build({ profile, itemRow: { kind: 'profile', title: null, is_active: false, live: false } });
    await inactive.svc.updateFeatured(SHOP, 'it1', { isActive: true });
    expect(inactive.limits.assertShowcaseSlot).toHaveBeenCalledWith(expect.anything(), SHOP, 'it1');
    const live = build({ profile, itemRow: { kind: 'card', title: 'Başlık', is_active: true, live: true } });
    await live.svc.updateFeatured(SHOP, 'it1', { title: 'Yeni başlık' });
    expect(live.limits.assertShowcaseSlot).not.toHaveBeenCalled();
  });

  it('süresi dolmuş öğe yeni bitiş tarihi verilmeden etkinleşmez (sessizce yayında değil kalmaz)', async () => {
    const row = { kind: 'profile', title: null, is_active: false, live: false, expired: true };
    await expect(build({ profile, itemRow: row }).svc.updateFeatured(SHOP, 'it1', { isActive: true })).rejects.toThrow(/süresi dolmuş/);
    await expect(build({ profile, itemRow: row }).svc.updateFeatured(SHOP, 'it1', { isActive: true, endsAt: null })).resolves.toBeDefined();
  });

  it('yorum yanıtı ve gizleme yazarın düzenleme zamanını (updated_at) değiştirmez', async () => {
    const { svc, log } = build({ profile });
    await svc.reply(SHOP, 'rv', USER, { text: 'Teşekkürler' }).catch(() => undefined);
    await svc.removeReply(SHOP, 'rv').catch(() => undefined);
    const ups = log.filter((l) => /^UPDATE shop_reviews/.test(l.sql));
    expect(ups).toHaveLength(2);
    for (const u of ups) expect(u.sql).not.toMatch(/updated_at/);
  });

  it('yoruma yanıt yalnız bu işletmenin yayındaki yorumuna yazılır', async () => {
    const { svc, log } = build({ profile });
    await expect(svc.reply(SHOP, 'rv', USER, { text: 'Teşekkürler' })).rejects.toBeInstanceOf(NotFoundException);
    const up = log.find((l) => /^UPDATE shop_reviews SET reply_text/.test(l.sql))!;
    expect(up.sql).toMatch(/shop_id = \$2/);
    expect(up.sql).toMatch(/status = 'visible'/);
  });
});
