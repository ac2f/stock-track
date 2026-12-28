import { QuoteStatus } from '../../../common/enums/quote-status.enum';
import { ShopContext } from '../../../common/shop/shop-context';
import { assertSeenRevision, quoteRevision } from '../quote-revision';
import { QuoteShareService } from './quote-share.service';
import { QuotesService } from './quotes.service';

const base = {
  currency: 'TRY', total: 1000, discountAmount: 0, validUntil: null, note: null,
  items: [{ name: 'Pleksi', description: null, quantity: 1, unit: 'piece', widthMm: null, heightMm: null, unitPrice: 1000, lineTotal: 1000 }],
};

/** İşletme fiyatı 1000 → 1500 yapınca, eski sayfaya bakan müşterinin onayı 1500'e sayılıyordu. */
describe('müşterinin gördüğü teklif', () => {
  it('fiyat, kalem, not ya da geçerlilik değişince iz değişir; aynı içerikte aynıdır', () => {
    const r = quoteRevision(base);
    expect(quoteRevision({ ...base })).toBe(r);
    const changed = [
      { ...base, total: 1500 }, { ...base, note: 'x' }, { ...base, validUntil: '2026-12-31T00:00:00Z' },
      { ...base, items: [{ ...base.items[0], quantity: 2 }] },
    ];
    for (const c of changed) expect(quoteRevision(c)).not.toBe(r);
  });

  it('değişmiş teklife yanıt 409; iz göndermeyen eski sayfa engellenmez', () => {
    expect(() => assertSeenRevision('eski', 'yeni')).toThrow('güncelledi');
    expect(() => assertSeenRevision('ayni', 'ayni')).not.toThrow();
    expect(() => assertSeenRevision(undefined, 'yeni')).not.toThrow();
  });
});

const log = { at: '2026-12-28T10:00:00Z', decision: 'rejected' as const, note: 'pahalı', name: 'Ayşe' };

describe('müşteri yanıtı ve teklif durumu', () => {
  const build = (quote: Record<string, unknown>) => {
    const service = Object.create(QuotesService.prototype) as QuotesService;
    const update = jest.fn(async () => undefined);
    Object.assign(service, { quotesRepo: { update }, eventEmitter: { emit: jest.fn() } });
    jest.spyOn(service, 'withQuoteLock').mockImplementation((_id, fn) => fn());
    jest.spyOn(service, 'findOne').mockResolvedValue(quote as never);
    return { service, update };
  };

  it('kilit alındığında teklif artık yanıt beklemiyorsa yanıt yazılmaz', async () => {
    const quote = { id: 'q', status: QuoteStatus.ACCEPTED, customerDecision: 'accepted' };
    const { service, update } = build(quote);
    const answer = { guard: jest.fn(), log, record: { customerDecision: 'rejected', customerDecisionNote: null, customerDecidedAt: null } };
    await expect(service.setStatus('q', QuoteStatus.REJECTED, {}, answer)).rejects.toThrow('yanıt beklemiyor');
    expect(update).not.toHaveBeenCalled();
    expect(quote.customerDecision).toBe('accepted');
  });

  it('yanıt geçmişe eklenir, öncekinin üstüne yazılmaz', async () => {
    const { service } = build({ id: 'q', status: QuoteStatus.SENT, customerAnswers: [{ note: 'ilk istek' }] });
    const saved = await service.setStatus('q', QuoteStatus.REJECTED, {}, { guard: jest.fn(), log });
    expect(saved.customerAnswers).toEqual([{ note: 'ilk istek' }, log]);
  });

  it('teklif bakarken değiştiyse durum değişmez', async () => {
    const { service, update } = build({ id: 'q', status: QuoteStatus.SENT });
    const guard = async () => assertSeenRevision('a', 'b');
    await expect(service.setStatus('q', QuoteStatus.REJECTED, {}, { guard, log })).rejects.toThrow('güncelledi');
    expect(update).not.toHaveBeenCalled();
  });

  it('reddedilen teklif yeniden gönderilince eski yanıt silinir (müşteri yeniden yanıtlayabilir)', async () => {
    const { service } = build({ id: 'q', status: QuoteStatus.REJECTED, customerDecision: 'rejected', customerDecisionNote: 'pahalı' });
    const saved = await service.setStatus('q', QuoteStatus.SENT);
    expect(saved).toMatchObject({ status: QuoteStatus.SENT, customerDecision: null, customerDecisionNote: null });
  });
});

describe('teklif paylaşma ve hatırlatma yazımı', () => {
  const build = (status: string) => {
    const qb = { select: () => qb, addSelect: () => qb, where: () => qb, getOne: async () => ({ shareToken: 'ab'.repeat(24) }) };
    const update = jest.fn(async (..._a: unknown[]) => undefined);
    const quotes = { findOne: async () => ({ id: 'q', status, quoteNo: 'T' }) };
    const args = [{ createQueryBuilder: () => qb, update }, {}, quotes, {}, {}, {}, {}] as unknown as ConstructorParameters<typeof QuoteShareService>;
    return { service: new QuoteShareService(...args), update };
  };

  it('kabul edilmiş teklif paylaşılırken okunan durum geri yazılmaz', async () => {
    const { service, update } = build(QuoteStatus.ACCEPTED);
    await ShopContext.run({}, () => service.share('q', 'u'));
    for (const [, set] of update.mock.calls) expect(set).not.toHaveProperty('status');
  });

  it('hatırlatma, gönderim anı sayılan updated_at alanını değiştirmez', async () => {
    const { service, update } = build(QuoteStatus.SENT);
    await ShopContext.run({}, () => service.markReminded('q'));
    const set = update.mock.calls[0][1] as { updatedAt: () => string };
    expect(set.updatedAt()).toBe('updated_at');
  });
});
