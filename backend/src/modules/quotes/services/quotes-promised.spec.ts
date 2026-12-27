import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { QuotesService } from './quotes.service';
import { CreateQuoteDto } from '../dto/create-quote.dto';
import { QuoteLineKind, QuoteStatus } from '../../../common/enums/quote-status.enum';

/** Teklife bir kez yazılan "söz verilen gün" o tekliften çıkan bütün işlere geçer. */
describe('teklifte söz verilen gün', () => {
  async function jobsOf(promisedDate: string | null) {
    const persist = jest.fn((_m: unknown, dto: { promisedDate?: string | null }) => Promise.resolve({ id: 'j', dto }));
    const manager = { find: jest.fn(async () => []), update: jest.fn(async () => undefined) };
    const service = Object.create(QuotesService.prototype) as QuotesService;
    Object.assign(service, {
      findOne: async () => ({
        id: 'q1', quoteNo: 'TKF-1', status: QuoteStatus.ACCEPTED, buyerCustomerId: 'c1', currency: 'TRY', promisedDate,
        items: [
          { id: 'i1', lineKind: QuoteLineKind.PROCESSING, plateId: 'p1', quantity: 1, unitPrice: 10 },
          { id: 'i2', lineKind: QuoteLineKind.SERVICE, itemName: 'Montaj', quantity: 1, unitPrice: 50, lineTotal: 50 },
        ],
      }),
      dataSource: { transaction: (fn: (m: unknown) => unknown) => fn(manager) },
      processingService: { persist },
      eventEmitter: { emit: jest.fn() },
    });
    await (service as unknown as { convertLocked: (id: string, u: string) => Promise<unknown> }).convertLocked('q1', 'u1');
    return persist.mock.calls.map(([, dto]) => dto.promisedDate ?? null);
  }

  it('işleme ve hizmet işlerine geçer', async () => {
    expect(await jobsOf('2026-12-29')).toEqual(['2026-12-29', '2026-12-29']);
  });

  it('teklifte gün yoksa işlerde de olmaz', async () => {
    expect(await jobsOf(null)).toEqual([null, null]);
  });

  it('takvimde olmayan gün reddedilir; boş ve verilmemiş kabul edilir', () => {
    const bad = (promisedDate?: unknown) =>
      validateSync(plainToInstance(CreateQuoteDto, { promisedDate })).some((e) => e.property === 'promisedDate');
    expect(['2026-02-30', '29.12.2026', ''].map(bad)).toEqual([true, true, true]);
    expect([bad('2026-12-29'), bad(null), bad()]).toEqual([false, false, false]);
  });
});
