import { QuotesService } from './quotes.service';
import { QuoteLineKind, QuoteStatus } from '../../../common/enums/quote-status.enum';

/** Müşteri talebinden açılan taslakta malzemesiz (serbest) işleme satırı olur; onaylanınca adıyla işe dönüşür. */
describe('malzemesiz işleme satırı', () => {
  async function jobOf(line: object) {
    const persist = jest.fn((_m: unknown, dto: Record<string, unknown>) => Promise.resolve({ id: 'j', dto }));
    const service = Object.create(QuotesService.prototype) as QuotesService;
    Object.assign(service, {
      findOne: async () => ({
        id: 'q1', quoteNo: 'TKF-1', status: QuoteStatus.ACCEPTED, buyerCustomerId: 'c1', currency: 'TRY',
        items: [{ id: 'i1', lineKind: QuoteLineKind.PROCESSING, ...line }],
      }),
      dataSource: { transaction: (fn: (m: unknown) => unknown) => fn({ find: jest.fn(async () => []), update: jest.fn() }) },
      processingService: { persist },
      eventEmitter: { emit: jest.fn() },
    });
    await (service as unknown as { convertLocked: (id: string, u: string) => Promise<unknown> }).convertLocked('q1', 'u1');
    return persist.mock.calls[0][1];
  }

  it('iş satırın adını taşır, ebat nota yazılır ve tutar teklifteki ölçüyle çıkar', async () => {
    const adet = await jobOf({ plateId: null, itemName: 'Tabela', billingUnit: 'piece', quantity: 2, unitPrice: 750, widthMm: 3000, heightMm: 1000, description: 'Işıklı' });
    expect(adet).toMatchObject({ title: 'Tabela', quantity: 2, billedQuantityValue: 2, overrideRatePerUnit: 750, note: 'Teklif TKF-1 — 3000×1000 mm — Işıklı' });
    const alan = await jobOf({ plateId: null, itemName: 'Tabela', billingUnit: 'area', quantity: 2, unitPrice: 100, widthMm: 3000, heightMm: 1000 });
    expect(alan).toMatchObject({ title: 'Tabela', billedQuantityValue: 6 });
  });

  it('malzemeli satır değişmez', async () => {
    const job = await jobOf({ plateId: 'p1', billingUnit: 'piece', quantity: 2, unitPrice: 750, widthMm: 100, heightMm: 100 });
    expect(job).toMatchObject({ plateId: 'p1', title: undefined, billedQuantityValue: undefined, note: 'Teklif TKF-1' });
  });
});
