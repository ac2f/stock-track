import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ReviewsService, ReviewActor } from './reviews.service';
import { DAILY_REVIEW_LIMIT, MIN_ACCOUNT_AGE_MS } from './showcase.util';

const TARGET = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TARGET_ROOT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0000';
const MY_SHOP = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ACCOUNT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const USER = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

interface World {
  platformOn: boolean;
  targetPublic: boolean;
  targetReviews: boolean;
  /** Yazar dükkânının ana dükkânı. */
  myRoot: string;
  canReview: boolean;
  userAgeMs: number;
  last24h: number;
  existing: boolean;
  verifiedAccount: boolean;
  verifiedShop: boolean;
  accountStatus: string;
  dup: boolean;
  reviewAuthorUser: string;
  alreadyReported: boolean;
  /** Yazarın bu işletmedeki son silinen yorumu gizlenmişti. */
  lastWasHidden?: boolean;
}
const base = (): World => ({
  platformOn: true,
  targetPublic: true,
  targetReviews: true,
  myRoot: MY_SHOP,
  canReview: true,
  userAgeMs: MIN_ACCOUNT_AGE_MS * 3,
  last24h: 0,
  existing: false,
  verifiedAccount: false,
  verifiedShop: false,
  accountStatus: 'active',
  dup: false,
  reviewAuthorUser: 'someone-else',
  alreadyReported: false,
});

const row = (over: object = {}) => ({
  id: 'r1', rating: 4, body: 'iyi', verified: false, status: 'visible', reply_text: null, reply_at: null,
  created_at: new Date(), updated_at: new Date(), ...over,
});

function build(w: World) {
  const log: { sql: string; params: unknown[] }[] = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    const s = sql.replace(/\s+/g, ' ');
    log.push({ sql: s, params });
    if (/system_settings/.test(s)) return [{ showcase_enabled: true, reviews_enabled: w.platformOn }];
    if (/FROM customer_accounts a JOIN users u/.test(s)) {
      return [{ id: ACCOUNT, account_type: 'individual', full_name: 'Ahmet Yılmaz', company_name: null, status: w.accountStatus, created_at: new Date(Date.now() - w.userAgeMs), is_active: true }];
    }
    if (/FROM shops s LEFT JOIN shop_profiles p ON p.shop_id = s.id AND p.deleted_at IS NULL, users u/.test(s)) {
      return [{ name: 'Benim Tabela', can_review: w.canReview, created_at: new Date(Date.now() - w.userAgeMs) }];
    }
    if (/FROM shops s JOIN shop_profiles p/.test(s)) {
      return w.targetPublic ? [{ id: TARGET, name: 'Hedef', reviews_enabled: w.targetReviews, root_id: TARGET_ROOT }] : [];
    }
    if (/SELECT COALESCE\(parent_shop_id, id\) AS root/.test(s)) return [{ root: w.myRoot }];
    if (/COUNT\(\*\) AS n FROM shop_reviews WHERE author_user_id/.test(s)) return [{ n: String(w.last24h) }];
    if (/SELECT status, hidden_note, hidden_at FROM shop_reviews/.test(s)) {
      return w.lastWasHidden ? [{ status: 'hidden', hidden_note: 'küfür', hidden_at: new Date() }] : [];
    }
    if (/SELECT id FROM shop_reviews WHERE shop_id/.test(s)) return w.existing ? [{ id: 'r1' }] : [];
    if (/FROM quote_requests r/.test(s)) return w.verifiedAccount ? [{ '?column?': 1 }] : [];
    if (/FROM shop_transfers t/.test(s)) return w.verifiedShop ? [{ '?column?': 1 }] : [];
    if (/^UPDATE shop_reviews SET rating/.test(s)) return [row({ verified: params[3] })];
    if (/^INSERT INTO shop_reviews/.test(s)) {
      if (w.dup) throw Object.assign(new Error('dup'), { code: '23505' });
      return [row({ rating: params[6], body: params[7], verified: params[8], status: params[9] ?? 'visible' })];
    }
    if (/SELECT id, rating, body, verified/.test(s)) return [row()];
    if (/FROM shop_reviews WHERE id = \$1 AND deleted_at IS NULL AND status = 'visible' FOR UPDATE/.test(s)) return [{ id: 'r1', author_user_id: w.reviewAuthorUser }];
    if (/^INSERT INTO shop_review_reports/.test(s)) return w.alreadyReported ? [] : [{ id: 'rep1' }];
    return [];
  });
  const tx = { query };
  const ds = { query, transaction: async (fn: (m: unknown) => unknown) => fn(tx) };
  const flags = { get: async () => ({ showcaseEnabled: true, reviewsEnabled: w.platformOn }) };
  return { svc: new ReviewsService(ds as never, flags as never), log, query };
}

const account: ReviewActor = { kind: 'account', userId: USER };
const shopActor = (over: Partial<Extract<ReviewActor, { kind: 'shop' }>> = {}): ReviewActor => ({
  kind: 'shop', userId: USER, shopId: MY_SHOP, isAdmin: true, isOwner: false, ...over,
});
const dto = { rating: 5, body: 'Çok memnun kaldık' };

describe('yorum yazma (ReviewsService.submit)', () => {
  it('müşteri hesabı yorum yazar; yorum hemen yayında (onay yok)', async () => {
    const { svc, log } = build(base());
    const r = await svc.submit(account, 'hedef', dto);
    expect(r.status).toBe('visible');
    const ins = log.find((l) => /^INSERT INTO shop_reviews/.test(l.sql))!;
    // yazar kimliği jetondan: hesap kimliği, kullanıcı kimliği ve yayın adı ("Ahmet Y.") yazılır
    expect(ins.params.slice(0, 6)).toEqual([TARGET, 'account', ACCOUNT, null, USER, 'Ahmet Y.']);
  });

  it('işletme yöneticisi işletme adına yazar; yazar adı işletme adıdır', async () => {
    const { svc, log } = build(base());
    await svc.submit(shopActor(), 'hedef', dto);
    const ins = log.find((l) => /^INSERT INTO shop_reviews/.test(l.sql))!;
    expect(ins.params.slice(0, 6)).toEqual([TARGET, 'shop', null, MY_SHOP, USER, 'Benim Tabela']);
  });

  it('yönetici olmayan çalışan ve sistem sahibi işletme adına yorum yazamaz', async () => {
    const { svc } = build(base());
    await expect(svc.submit(shopActor({ isAdmin: false }), 'hedef', dto)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.submit(shopActor({ isOwner: true }), 'hedef', dto)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('kendi işletmesine (aynı işletme grubu: ana dükkân/şube) yorum yapamaz', async () => {
    const { svc } = build({ ...base(), myRoot: TARGET_ROOT });
    await expect(svc.submit(shopActor(), 'hedef', dto)).rejects.toThrow(/Kendi işletmenize/);
  });

  it('işletmenin canReview ayarı kapalıysa yorum yapamaz', async () => {
    const { svc } = build({ ...base(), canReview: false });
    await expect(svc.submit(shopActor(), 'hedef', dto)).rejects.toThrow(/kapalı/);
  });

  it('hedef işletme yorum almıyorsa (reviewsEnabled kapalı) yorum yazılamaz', async () => {
    const { svc } = build({ ...base(), targetReviews: false });
    await expect(svc.submit(account, 'hedef', dto)).rejects.toThrow(/yorum almıyor/);
  });

  it('sistem ana anahtarı kapalıysa yazılamaz', async () => {
    const { svc } = build({ ...base(), platformOn: false });
    await expect(svc.submit(account, 'hedef', dto)).rejects.toThrow(/sistem tarafından kapalı/);
  });

  it('yayında olmayan/yok işletme 404 (var olup olmadığı sızmaz)', async () => {
    const { svc } = build({ ...base(), targetPublic: false });
    await expect(svc.submit(account, 'hedef', dto)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('24 saatten yeni hesap yorum yazamaz', async () => {
    const { svc } = build({ ...base(), userAgeMs: 3_600_000 });
    await expect(svc.submit(account, 'hedef', dto)).rejects.toThrow(/24 saat/);
  });

  it('günlük sınır dolunca yeni yorum yazılamaz', async () => {
    const { svc } = build({ ...base(), last24h: DAILY_REVIEW_LIMIT });
    await expect(svc.submit(account, 'hedef', dto)).rejects.toThrow(/Günlük/);
  });

  it('askıdaki müşteri hesabı yazamaz', async () => {
    const { svc } = build({ ...base(), accountStatus: 'suspended' });
    await expect(svc.submit(account, 'hedef', dto)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('aynı yazar aynı işletmeye tek yorum: var olan yorum GÜNCELLENİR (yenisi eklenmez); yeni hesap/günlük sınır düzenlemeyi engellemez', async () => {
    const { svc, log } = build({ ...base(), existing: true, userAgeMs: 1000, last24h: 99 });
    await svc.submit(account, 'hedef', dto);
    expect(log.some((l) => /^UPDATE shop_reviews SET rating/.test(l.sql))).toBe(true);
    expect(log.some((l) => /^INSERT INTO shop_reviews/.test(l.sql))).toBe(false);
  });

  it('gizlenen yorumu silip yeniden yazmak yayına döndürmez; gizli kalır, sistem sahibi açar', async () => {
    const { svc } = build({ ...base(), lastWasHidden: true });
    expect((await svc.submit(account, 'hedef', dto)).status).toBe('hidden');
  });

  it('eşzamanlı ikinci ekleme benzersiz dizine takılırsa 409 döner', async () => {
    const { svc } = build({ ...base(), dup: true });
    await expect(svc.submit(account, 'hedef', dto)).rejects.toBeInstanceOf(ConflictException);
  });

  it('"doğrulanmış": müşteri için teklif talebi/bağlı kayıt, işletme için tamamlanmış dükkânlar arası satış', async () => {
    const a = build({ ...base(), verifiedAccount: true });
    expect((await a.svc.submit(account, 'hedef', dto)).verified).toBe(true);
    const a0 = build(base());
    expect((await a0.svc.submit(account, 'hedef', dto)).verified).toBe(false);
    const s = build({ ...base(), verifiedShop: true });
    expect((await s.svc.submit(shopActor(), 'hedef', dto)).verified).toBe(true);
    const s0 = build(base());
    expect((await s0.svc.submit(shopActor(), 'hedef', dto)).verified).toBe(false);
  });

  it('doğrulama sorguları parametrelidir ve yalnız hedef işletmeyle sınırlıdır (başka işletmenin kaydı sayılmaz)', async () => {
    const { svc, log } = build(base());
    await svc.submit(account, 'hedef', dto);
    const q = log.find((l) => /FROM quote_requests r/.test(l.sql))!;
    expect(q.params).toEqual([ACCOUNT, TARGET]);
    expect(q.sql).toMatch(/r\.shop_id = \$2/);
    expect(q.sql).toMatch(/l\.shop_id = \$2/);
    const t = build(base());
    await t.svc.submit(shopActor(), 'hedef', dto);
    const tq = t.log.find((l) => /FROM shop_transfers t/.test(l.sql))!;
    expect(tq.params).toEqual([MY_SHOP, TARGET]);
    expect(tq.sql).toMatch(/status = 'completed'/);
  });

  it('günlük sayım silinmiş yorumları da sayar (sil-yeniden yaz ile sınır aşılamaz)', async () => {
    const { svc, log } = build(base());
    await svc.submit(account, 'hedef', dto);
    const c = log.find((l) => /COUNT\(\*\) AS n FROM shop_reviews WHERE author_user_id/.test(l.sql))!;
    expect(c.sql).not.toMatch(/deleted_at/);
  });
});

describe('şikâyet (ReviewsService.report)', () => {
  it('şikâyet kaydı yazılır ve yorumun açık şikâyet sayacı artar', async () => {
    const { svc, log } = build(base());
    await expect(svc.report(account, 'r1', { reason: 'abuse', note: 'hakaret' })).resolves.toEqual({ ok: true });
    expect(log.some((l) => /UPDATE shop_reviews SET open_reports = open_reports \+ 1/.test(l.sql))).toBe(true);
  });

  it('kendi yorumunu bildiremez; aynı yorumu ikinci kez bildiremez', async () => {
    await expect(build({ ...base(), reviewAuthorUser: USER }).svc.report(account, 'r1', { reason: 'spam' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(build({ ...base(), alreadyReported: true }).svc.report(account, 'r1', { reason: 'spam' })).rejects.toBeInstanceOf(ConflictException);
  });

  it('işletme adına yalnız yönetici bildirir', async () => {
    await expect(build(base()).svc.report(shopActor({ isAdmin: false }), 'r1', { reason: 'other' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(build(base()).svc.report(shopActor(), 'r1', { reason: 'other' })).resolves.toEqual({ ok: true });
  });
});

describe('yorum görünümü (mine)', () => {
  it('uygunsa allowed=true, kural çiğneniyorsa nedeni döner (arayüz formu buna göre çizer)', async () => {
    const ok = await build(base()).svc.mine(account, 'hedef');
    expect(ok).toMatchObject({ allowed: true, reason: null, review: null });
    const no = await build({ ...base(), myRoot: TARGET_ROOT }).svc.mine(shopActor(), 'hedef');
    expect(no.allowed).toBe(false);
    expect(no.reason).toMatch(/Kendi işletmenize/);
  });
});
