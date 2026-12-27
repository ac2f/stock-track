import { ShopContext } from '../../../common/shop/shop-context';
import { dueReminder, QuoteShareService } from './quote-share.service';

describe('Yanıtsız teklif hatırlatması', () => {
  const sent = new Date('2026-12-01T10:00:00Z');
  const at = (d: number) => sent.getTime() + d * 86_400_000;

  it('3. günde bir kez, 7. günde yeniden', () => {
    expect(dueReminder(sent, null, at(2))).toBeNull();
    expect(dueReminder(sent, null, at(3))).toBe(3);
    expect(dueReminder(sent, new Date(at(3)), at(5))).toBeNull();
    expect(dueReminder(sent, new Date(at(3)), at(7))).toBe(7);
    expect(dueReminder(sent, new Date(at(7)), at(10))).toBeNull();
  });

  it('hiç hatırlatılmamış eski teklifte yalnız en büyük eşik', () => {
    expect(dueReminder(sent, null, at(9))).toBe(7);
  });
});

/** Yerel sunucuda üretilip müşteriye gönderilen bağlantı, işlem merkeze aktarılınca başka bir anahtar almamalı. */
describe('Teklif bağlantısı ve yerel sunucu', () => {
  const KEPT = 'ab'.repeat(24);
  const build = (used: string[] = []) => {
    const qb = { select: () => qb, addSelect: () => qb, where: () => qb, getOne: async () => ({ shareToken: null }) };
    const repo = {
      createQueryBuilder: () => qb,
      update: jest.fn(async () => undefined),
      exist: jest.fn(async (o: { where: { shareToken: string } }) => used.includes(o.where.shareToken)),
    };
    const quotes = { findOne: async () => ({ id: 'q', status: 'draft', quoteNo: 'TKF-1', sharedAt: null }) };
    const args = [repo, {}, quotes, {}, {}, {}, {}] as unknown as ConstructorParameters<typeof QuoteShareService>;
    return new QuoteShareService(...args);
  };
  const share = (service: QuoteShareService, kept?: string) => {
    const capture = { inserted: [], docNos: {} as Record<string, string> };
    const replay = kept
      ? { replicaId: 'r', actor: 'user' as const, clientIds: {}, docNos: { 'quotes.share_token': kept } }
      : undefined;
    return ShopContext.run({ sync: { replay, capture } }, async () => ({ token: (await service.share('q', 'u')).token, capture }));
  };

  it('yerelde üretilen anahtar giden kutusuna not edilir', async () => {
    const { token, capture } = await share(build());
    expect(token).toMatch(/^[a-f0-9]{48}$/);
    expect(capture.docNos['quotes.share_token']).toBe(token);
  });

  it('merkezde aynı anahtar kullanılır; doluysa ya da bozuksa yenisi üretilir', async () => {
    expect((await share(build(), KEPT)).token).toBe(KEPT);
    expect((await share(build([KEPT]), KEPT)).token).not.toBe(KEPT);
    expect((await share(build(), 'kisa')).token).toMatch(/^[a-f0-9]{48}$/);
  });
});
