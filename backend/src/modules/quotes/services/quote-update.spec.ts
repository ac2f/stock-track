import { NotFoundException } from '@nestjs/common';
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
    const quote = { id: 'q', status: 'draft', buyerCustomerId: 'eski', buyerCustomer: eski, remindedAt: null, sentAt: null, customerViewedAt: null };
    const service = Object.create(QuotesService.prototype) as QuotesService;
    const save = jest.fn(async (q: unknown) => q);
    Object.assign(service, {
      withQuoteLock: (_id: string, fn: () => unknown) => fn(),
      findOne: async () => quote,
      buildQuoteData: async () => ({ fields: { buyerCustomerId: 'yeni' }, items: [], buyer: yeni }),
      finalizeIfAsked: async (q: unknown) => q,
      dataSource: { transaction: (cb: (m: unknown) => unknown) => cb({ delete: jest.fn(), save }) },
    });
    const saved = await service.update('q', {} as never);
    // Bu sırada paylaşma ya da hatırlatma bu alanları yazmış olabilir: okunan eski değer geri yazılmaz.
    for (const k of ['status', 'remindedAt', 'sentAt', 'customerViewedAt']) expect(save.mock.calls[0][0]).not.toHaveProperty(k);
    expect(saved).toMatchObject({ status: 'draft', buyerCustomerId: 'yeni' });
    expect(save.mock.calls[0][0]).toMatchObject({ buyerCustomerId: 'yeni', buyerCustomer: { id: 'yeni' } });
  });

  it('ekranda görülenden beri düzenlenen teklif kaydedilmez, kabul edilmez, dönüştürülmez', async () => {
    const quote = { id: 'q', status: 'draft', items: [{ id: 'yeni-kalem' }] };
    const update = jest.fn(async () => undefined);
    const buildQuoteData = jest.fn(async () => ({ fields: {}, items: [], buyer: {} }));
    const service = Object.assign(Object.create(QuotesService.prototype), {
      withQuoteLock: (_id: string, fn: () => unknown) => fn(),
      findOne: async () => quote,
      buildQuoteData,
      materializePending: jest.fn(),
      quotesRepo: { update },
      eventEmitter: { emit: jest.fn() },
    }) as QuotesService;
    const eski = { seenItemId: 'eski-kalem' };
    await expect(service.update('q', eski as never)).rejects.toMatchObject({ status: 409, response: { code: 'QUOTE_CHANGED' } });
    await expect(service.setStatus('q', 'accepted' as never, undefined, undefined, 'eski-kalem')).rejects.toMatchObject({ status: 409 });
    expect(quote.status).toBe('draft');
    quote.status = 'accepted';
    await expect(service.convert('q', 'u', eski)).rejects.toMatchObject({ status: 409 });
    expect(buildQuoteData).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    quote.status = 'draft';
    await service.setStatus('q', 'accepted' as never, undefined, undefined, 'yeni-kalem');
    // Yalnız değişen sütunlar: aynı anda yazılan "hatırlatıldı" bilgisi silinmesin.
    expect(update).toHaveBeenCalledWith('q', { status: 'accepted', acceptedAt: expect.any(Date), lostReason: null, lostNote: null });
  });

  it('"kaydet ve dönüştür" sırasında başkası teklifi dönüştürdüyse ikinci kez dönüştürülmez', async () => {
    const convert = jest.fn();
    const update = jest.fn(async (..._a: unknown[]) => ({ affected: 0 }));
    const service = Object.assign(Object.create(QuotesService.prototype), { quotesRepo: { update }, convert });
    await expect(service.finalizeIfAsked({ id: 'q' }, { finalize: 'convert' }, 'u')).rejects.toMatchObject({ status: 409 });
    expect(update.mock.calls[0][0]).toMatchObject({ id: 'q', status: expect.anything() });
    expect(convert).not.toHaveBeenCalled();
  });

  it('giderin türü ve projesi sütun olarak yazılır; verilmeyen alan yazılmaz', async () => {
    const update = jest.fn(async () => undefined);
    const service = Object.create(ExpensesService.prototype) as ExpensesService;
    const row = { id: 'g', categoryId: 'eski', category: { id: 'eski' } };
    Object.assign(service, { expensesRepo: { findOne: async () => row, findOneOrFail: async () => row, update } });
    await service.updateExpense('g', { categoryId: 'yeni', projectId: null, amount: undefined } as never);
    expect(update).toHaveBeenCalledWith('g', { categoryId: 'yeni', projectId: null });
  });

  it('tabakası tükenen teklif düzenlenir; tükenen tabaka yeni kaleme seçilemez', async () => {
    const service = Object.create(QuotesService.prototype) as QuotesService;
    const findOne = jest.fn(async () => Promise.reject(new Error('Stok kalemi bulunamadı.')));
    Object.assign(service, {
      defaultCurrency: 'TRY',
      customersService: { findOne: async () => ({ id: 'c' }) },
      settings: { getCutPricing: async () => ({}) },
      platesService: { findOne },
      itemsRepo: { create: (x: unknown) => x },
      plateIntake: { assertCategories: async () => undefined, assertVariants: async () => undefined },
      services: { activeBundles: async () => [] },
      fiscal: { computeVat: async () => null, resolveTermDays: async () => null },
      currencyService: { baseCurrency: 'TRY', convert: async (a: number) => ({ amount: a, rate: 1 }) },
    });
    const build = (service as unknown as {
      buildQuoteData: (d: unknown, old?: unknown[]) => Promise<{ items: { lineTotal: number; widthMm: number }[] }>;
    }).buildQuoteData.bind(service);
    const dto = { buyerCustomerId: 'c', items: [{ lineKind: 'sale', plateId: 'p', billingUnit: 'area', quantity: 1, unitPrice: 120 }] };
    const old = [
      { plateId: 'p', widthMm: 500, heightMm: 500, plate: { deletedAt: new Date(), measurementType: 'area', widthMm: 0, heightMm: 0 } },
    ];
    expect((await build(dto, old)).items[0]).toMatchObject({ lineTotal: 30, widthMm: 500 });
    await expect(build(dto)).rejects.toThrow('Stok kalemi bulunamadı.');
    await expect(build(dto, [{ ...old[0], plateId: 'baska' }])).rejects.toThrow('Stok kalemi bulunamadı.');
  });

  it('hizmeti ya da kademesi katalogdan silinmiş kalem teklifte kendi adı ve birimiyle kalır; yeni kalemde seçilemez', async () => {
    const service = Object.assign(Object.create(QuotesService.prototype), {
      defaultCurrency: 'TRY',
      customersService: { findOne: async () => ({ id: 'c' }) },
      settings: { getCutPricing: async () => ({}) },
      itemsRepo: { create: (x: unknown) => x },
      plateIntake: { assertCategories: async () => undefined, assertVariants: async () => undefined },
      services: { activeBundles: async () => [], resolveLine: async () => { throw new NotFoundException('Hizmet bulunamadı.'); } },
      fiscal: { computeVat: async () => null, resolveTermDays: async () => null },
      currencyService: { baseCurrency: 'TRY', convert: async (a: number) => ({ amount: a, rate: 1 }) },
    });
    const build = (service as unknown as { buildQuoteData: (d: unknown, old?: unknown[]) => Promise<{ items: unknown[] }> }).buildQuoteData.bind(service);
    const dto = { buyerCustomerId: 'c', items: [{ lineKind: 'service', serviceTypeId: 't', serviceTierId: 'k', quantity: 2, unitPrice: 50 }] };
    const old = [{ serviceTypeId: 't', serviceTierId: 'k', itemName: 'Büküm — Standart', billingUnit: 'length' }];
    expect((await build(dto, old)).items[0]).toMatchObject({
      serviceTypeId: 't', serviceTierId: 'k', itemName: 'Büküm — Standart', billingUnit: 'length', lineTotal: 100,
    });
    await expect(build(dto)).rejects.toThrow('Hizmet bulunamadı.');
    await expect(build(dto, [{ ...old[0], serviceTierId: 'baska' }])).rejects.toThrow('Hizmet bulunamadı.');
  });
});
