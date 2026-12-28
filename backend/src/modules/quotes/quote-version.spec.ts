import { QuoteStatus } from '../../common/enums/quote-status.enum';
import { ShopContext } from '../../common/shop/shop-context';
import { Quote } from './entities/quote.entity';
import { keepVersion, snapshotQuote } from './quote-version';

const quote = (over: object = {}) =>
  ({
    id: 'q', version: 2, status: QuoteStatus.SENT, sentAt: new Date('2026-12-01T09:00:00Z'), buyerCustomerId: 'c', currency: 'TRY', total: '1000.00', note: null,
    items: [{ lineKind: 'sale', itemName: 'Tabela', quantity: '1.00', unitPrice: '1000.00', lineTotal: '1000.00', plate: null, commissionPercent: null }],
    ...over,
  }) as unknown as Quote;

const run = async (before: Quote, after: Quote) => {
  const insert = jest.fn(async (..._a: unknown[]) => undefined);
  const update = jest.fn(async (..._a: unknown[]) => undefined);
  const manager = { findOne: async () => after, insert, update };
  const kept = await ShopContext.run({}, () => keepVersion(manager as never, 'q', snapshotQuote(before), 'u'));
  return { kept, row: insert.mock.calls[0]?.[1] as Record<string, unknown>, set: update.mock.calls[0]?.[2] as Record<string, unknown> };
};

describe('teklifin gönderilmiş hâlleri', () => {
  it('gönderilmiş teklif değişince eski hâl, yanıtlarıyla saklanır; yeni hâl gönderilmiş sayılır', async () => {
    const answers = [{ at: 'x', decision: 'revision', note: 'montajı çıkarın', name: null }];
    const r = await run(quote(), quote({ total: '800.00', customerAnswers: answers }));
    expect(r.row).toMatchObject({ version: 2, total: 1000, replacedById: 'u', answers, items: [{ displayName: 'Tabela', unitPrice: '1000.00' }] });
    expect(r.set).toMatchObject({ version: 3, customerAnswers: null, sentAt: expect.any(Date) });
  });

  it('taslak denemeleri saklanmaz', async () => {
    const draft = { status: QuoteStatus.DRAFT, sentAt: null };
    expect((await run(quote(draft), quote({ ...draft, total: '5.00' }))).kept).toBe(false);
  });

  it('gönderildikten sonra taslağa alınıp değiştirilen teklifin gönderilmiş hâli saklanır; yenisi henüz gönderilmemiştir', async () => {
    const r = await run(quote({ status: QuoteStatus.DRAFT }), quote({ status: QuoteStatus.DRAFT, total: '5.00' }));
    expect(r.kept).toBe(true);
    expect(r.set.sentAt).toBeNull();
  });

  it('özellikten önce gönderilmiş (gönderim anı boş) teklif de saklanır', async () => {
    expect((await run(quote({ sentAt: null }), quote({ total: '5.00' }))).kept).toBe(true);
  });

  it('müşterinin görmediği değişiklik (makine, komisyon) ya da değişmeden kaydetmek yeni hâl açmaz', async () => {
    const same = quote({ machineId: 'm', items: [{ ...quote().items[0], quantity: 1, unitPrice: 1000, commissionPercent: 10 }] });
    expect((await run(quote(), same)).kept).toBe(false);
  });
});
