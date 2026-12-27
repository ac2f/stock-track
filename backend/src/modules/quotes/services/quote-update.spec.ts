import { QuotesService } from './quotes.service';
import { ExpensesService } from '../../expenses/expenses.service';

/**
 * TypeORM'da eager yüklenen ilişki nesnesi, yanındaki kimlik sütununu kayıtta ezer: teklifin müşterisi ya da
 * giderin türü değiştirilince "kaydedildi" deniyor, eski değer kalıyordu.
 */
describe('düzenlemede değiştirilen ilişki kaydedilir', () => {
  it('teklifin müşterisi değişince ilişki nesnesi de değişir', async () => {
    const eski = { id: 'eski' };
    const yeni = { id: 'yeni' };
    const quote = { id: 'q', status: 'draft', buyerCustomerId: 'eski', buyerCustomer: eski };
    const service = Object.create(QuotesService.prototype) as QuotesService;
    const save = jest.fn(async (q: unknown) => q);
    Object.assign(service, {
      withQuoteLock: (_id: string, fn: () => unknown) => fn(),
      findOne: async () => quote,
      buildQuoteData: async () => ({ fields: { buyerCustomerId: 'yeni' }, items: [], buyer: yeni }),
      finalizeIfAsked: async (q: unknown) => q,
      dataSource: { transaction: (cb: (m: unknown) => unknown) => cb({ delete: jest.fn(), save }) },
    });
    await service.update('q', {} as never);
    expect(save.mock.calls[0][0]).toMatchObject({ buyerCustomerId: 'yeni', buyerCustomer: { id: 'yeni' } });
  });

  it('giderin türü ve projesi sütun olarak yazılır; verilmeyen alan yazılmaz', async () => {
    const update = jest.fn(async () => undefined);
    const service = Object.create(ExpensesService.prototype) as ExpensesService;
    const row = { id: 'g', categoryId: 'eski', category: { id: 'eski' } };
    Object.assign(service, { expensesRepo: { findOne: async () => row, findOneOrFail: async () => row, update } });
    await service.updateExpense('g', { categoryId: 'yeni', projectId: null, amount: undefined } as never);
    expect(update).toHaveBeenCalledWith('g', { categoryId: 'yeni', projectId: null });
  });
});
