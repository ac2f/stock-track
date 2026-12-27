import { NotFoundException } from '@nestjs/common';
import { PublicShowcaseService } from './public-showcase.service';
import { PUBLIC_SHOP_SQL } from './showcase.sql';

const SHOP_ID = '11111111-1111-4111-8111-111111111111';
const PHONE = '0532 111 22 33';
const WEB = 'https://gizli-web.example';

function build(opts: { review?: object; enabled?: boolean; reviews?: boolean; contactShow?: object; shopOpen?: boolean } = {}) {
  const log: string[] = [];
  const shopRow = {
    id: SHOP_ID, name: 'Öz Tabela', province: 'Ankara', district: 'Çankaya', phone: PHONE, website: WEB, member_since: new Date(),
    slug: 'oz-tabela', intro: 'Tanıtım', hours: null, whatsapp: '0533 444 55 66', contact_show: opts.contactShow ?? {}, reviews_enabled: true, can_review: true,
  };
  const query = jest.fn(async (sql: string) => {
    const s = sql.replace(/\s+/g, ' ');
    log.push(s);
    if (/FROM shops s JOIN shop_profiles p ON p.shop_id = s.id AND p.deleted_at IS NULL WHERE p.slug/.test(s)) return opts.shopOpen === false ? [] : [shopRow];
    if (/FROM shop_labels sl JOIN business_labels/.test(s)) return [{ shop_id: SHOP_ID, id: 'l1', name: 'Tabela' }];
    if (/COUNT\(\*\) AS n, COALESCE\(AVG/.test(s)) return [{ n: '3', avg: 4.5 }];
    if (/GROUP BY rating/.test(s)) return [{ rating: 5, n: '2' }, { rating: 4, n: '1' }];
    if (/SELECT id FROM shop_profile_photos/.test(s)) return [{ id: 'p1' }];
    if (/COUNT\(\*\) AS n FROM shop_reviews/.test(s)) return [{ n: '1' }];
    if (/FROM shop_reviews WHERE shop_id/.test(s)) {
      return [{ id: 'rv1', author_kind: 'account', author_name: 'Ahmet Y.', rating: 5, body: 'iyi', verified: true, reply_text: null, reply_at: null, created_at: new Date(), updated_at: new Date(), ...opts.review }];
    }
    if (/COUNT\(\*\) AS n FROM shops s/.test(s)) return [{ n: '1' }];
    if (/FROM shops s JOIN shop_profiles/.test(s) && /ORDER BY/.test(s)) {
      return [{ id: SHOP_ID, name: 'Öz Tabela', province: 'Ankara', district: 'Çankaya', slug: 'oz-tabela', intro: 'Tanıtım', reviews_enabled: true, n: '3', avg: 4.5, featured: true, has_logo: true, cover_photo_id: 'p1' }];
    }
    return [];
  });
  const flags = { get: async () => ({ showcaseEnabled: opts.enabled !== false, reviewsEnabled: opts.reviews !== false }) };
  const geo = { canonicalProvince: (x: string) => x };
  return { svc: new PublicShowcaseService({ query } as never, flags as never, geo as never), log };
}

const q = (over: object = {}) => ({ page: 1, limit: 20, skip: 0, ...over }) as never;

describe('herkese açık vitrin — sızıntı yok', () => {
  it('işletme "telefon/web göster" demediyse iletişim bilgisi dönmez (WhatsApp numarası da)', async () => {
    const { svc } = build({ contactShow: {} });
    const d = await svc.detail('oz-tabela');
    expect(d.contact).toEqual({ phone: null, whatsapp: null, website: null });
    const json = JSON.stringify(d);
    expect(json).not.toContain('111 22 33');
    expect(json).not.toContain('gizli-web');
    expect(json).not.toContain('444 55 66');
  });

  it('yalnız seçilen iletişim bilgileri görünür', async () => {
    const { svc } = build({ contactShow: { phone: true, whatsapp: true, website: false } });
    const d = await svc.detail('oz-tabela');
    expect(d.contact.phone).toBe(PHONE);
    expect(d.contact.whatsapp).toEqual({ number: '905334445566', link: 'https://wa.me/905334445566' });
    expect(d.contact.website).toBeNull();
  });

  it('yanıtlarda dahili kimlik, e-posta ya da kullanıcı alanı yok (kimlik = slug)', async () => {
    const { svc } = build({ contactShow: { phone: true } });
    const all = JSON.stringify([await svc.detail('oz-tabela'), await svc.list(q()), await svc.reviews('oz-tabela', q())]);
    expect(all).not.toContain(SHOP_ID);
    for (const bad of ['email', 'author_user_id', 'authorUserId', 'authorAccountId', 'authorShopId', 'userId', 'shopId', 'taxId', 'balance', 'price']) {
      expect(all).not.toContain(`"${bad}"`);
    }
    // liste kartı yalnız belirlenen alanları taşır
    const card = (await svc.list(q())).items[0];
    expect(Object.keys(card).sort()).toEqual(['coverPhotoId', 'district', 'featured', 'hasLogo', 'intro', 'labels', 'name', 'province', 'rating', 'slug']);
  });

  it('her işletme okuması açık-işletme koşulunu (profil açık, hesap etkin, moderasyon dışı) taşır', async () => {
    const { svc, log } = build();
    await svc.list(q());
    await svc.detail('oz-tabela');
    await svc.reviews('oz-tabela', q());
    await svc.showcase();
    await svc.facets('Ankara');
    await svc.logo('oz-tabela').catch(() => undefined);
    await svc.photo('oz-tabela', 'p1').catch(() => undefined);
    await svc.itemImage('x').catch(() => undefined);
    const shopReads = log.filter((s) => /FROM shops s|JOIN shops s/.test(s));
    expect(shopReads.length).toBeGreaterThanOrEqual(8);
    for (const s of shopReads) expect(s).toContain(PUBLIC_SHOP_SQL.replace(/\s+/g, ' '));
    expect(PUBLIC_SHOP_SQL).toContain('p.is_public');
    expect(PUBLIC_SHOP_SQL).toContain('NOT p.moderation_hidden');
    expect(PUBLIC_SHOP_SQL).toContain(`s.status = 'active'`);
    expect(PUBLIC_SHOP_SQL).toContain('subscription_until');
  });

  it('yorum listesi yalnız yayındaki (gizlenmemiş, silinmemiş) yorumları okur', async () => {
    const { svc, log } = build();
    await svc.reviews('oz-tabela', q());
    const s = log.find((x) => /FROM shop_reviews WHERE shop_id = \$1 AND deleted_at IS NULL AND status = 'visible'\s+ORDER BY/.test(x));
    expect(s).toBeDefined();
  });

  it('işletmenin yanıtı yorumu "düzenlendi" göstermez; yazarın değişikliği gösterir', async () => {
    const created_at = new Date('2026-01-01T10:00:00Z');
    const later = new Date('2026-01-03T10:00:00Z');
    const edited = async (review: object) => (await build({ review: { created_at, ...review } }).svc.reviews('oz-tabela', q())).items[0].edited;
    expect(await edited({ updated_at: later, reply_text: 'Teşekkürler', reply_at: later })).toBe(false);
    expect(await edited({ updated_at: later })).toBe(true);
  });

  it('açık olmayan/yok işletme 404', async () => {
    const { svc } = build({ shopOpen: false });
    await expect(svc.detail('yok')).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.reviews('yok', q())).rejects.toBeInstanceOf(NotFoundException);
  });

  it('sistem vitrin anahtarı kapalıyken liste boş, sayfa 404, şerit boş', async () => {
    const { svc } = build({ enabled: false });
    expect((await svc.list(q())).items).toEqual([]);
    await expect(svc.detail('oz-tabela')).rejects.toBeInstanceOf(NotFoundException);
    expect(await svc.showcase()).toEqual({ items: [] });
    expect(await svc.facets()).toEqual({ provinces: [], districts: [], labels: [] });
  });

  it('yorum ana anahtarı kapalıyken puan ve yorumlar gizlenir', async () => {
    const { svc } = build({ reviews: false });
    const d = await svc.detail('oz-tabela');
    expect(d.reviews).toMatchObject({ enabled: false, count: 0 });
    expect((await svc.reviews('oz-tabela', q())).items).toEqual([]);
    expect((await svc.list(q())).items[0].rating.count).toBe(0);
  });

  it('kullanıcı girdisi (arama, il, etiket) SQL metnine değil parametreye gider', async () => {
    const { svc, log } = build();
    await svc.list(q({ q: "x'; DROP TABLE shops;--", il: "A'nkara", label: "'; --", sort: 'rating' }));
    const main = log.find((s) => /ORDER BY/.test(s) && /LIMIT/.test(s))!;
    expect(main).not.toContain('DROP TABLE');
    expect(main).not.toContain("A'nkara");
  });

  it('sıralama: öne çıkanlar önce, sonra Bayes puanı', async () => {
    const { svc, log } = build();
    await svc.list(q());
    const main = log.find((s) => /ORDER BY/.test(s) && /LIMIT/.test(s))!;
    expect(main).toMatch(/ORDER BY featured DESC, \(\(COALESCE\(r\.n, 0\) \* COALESCE\(r\.avg, 0\) \+ 5 \* 3\.5\)/);
    log.length = 0;
    await svc.list(q({ sort: 'rating' }));
    expect(log.find((s) => /ORDER BY/.test(s) && /LIMIT/.test(s))).toMatch(/ORDER BY \(\(COALESCE/);
  });
});
