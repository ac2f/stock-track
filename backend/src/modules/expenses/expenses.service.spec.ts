import { ExpensesService } from './expenses.service';

describe('sürekli gider vadesi', () => {
  const build = (day: number) => {
    const qb = { where: () => qb, andWhere: () => qb, getCount: async () => 0 };
    const service = Object.create(ExpensesService.prototype) as ExpensesService;
    Object.assign(service, {
      categoriesRepo: { find: async () => [{ id: 'k', name: 'Kira', recurringAmount: 100, recurringDayOfMonth: day }] },
      expensesRepo: { createQueryBuilder: () => qb },
    });
    return service;
  };

  it.each([
    [31, '2026-12-10', '2026-12-31'],
    [31, '2026-02-10', '2026-02-28'],
    [30, '2028-02-10', '2028-02-29'],
    [5, '2026-02-10', '2026-02-05'],
  ])('ayın %i. günü, %s → %s (o gün yoksa ayın sonu)', async (day, asOf, due) => {
    const [p] = await build(day).pendingRecurring(new Date(`${asOf}T09:00:00Z`));
    expect(p.dueDate).toBe(due);
  });
});

describe('sürekli gider "Ödendi"', () => {
  const build = (paid: number) => {
    const calls: string[] = [];
    const params: Record<string, unknown> = {};
    const qb = {
      where: (_: string, p: object) => (Object.assign(params, p), qb),
      andWhere: (_: string, p: object) => (Object.assign(params, p), qb),
      getCount: async () => (calls.push('say'), paid),
    };
    const save = async (e: object) => (calls.push('yaz'), e);
    const manager = {
      findOne: async (_: unknown, o: { lock?: object }) => void calls.push(o.lock ? 'kilit' : 'oku'),
      getRepository: () => ({ createQueryBuilder: () => qb }),
      save,
    };
    const service = Object.create(ExpensesService.prototype) as ExpensesService;
    Object.assign(service, {
      categoriesRepo: { findOne: async () => ({ id: 'k', name: 'Kira' }) },
      expensesRepo: { create: (e: object) => e, save, manager: { transaction: (fn: (m: unknown) => unknown) => fn(manager) } },
    });
    return { service, calls, params };
  };
  const dto = { categoryId: 'k', amount: 100, expenseDate: '2026-12-28' };

  it('o ay ödenmişse ikinci gider yazılmaz', async () => {
    const { service, calls } = build(1);
    await expect(service.createExpense({ ...dto, onlyIfPending: true })).rejects.toThrow('zaten ödenmiş');
    expect(calls).toEqual(['kilit', 'say']);
  });

  it('ödenmemişse tür satırı kilitliyken sayılıp yazılır; aralık giderin ayıdır (yıl sonu dahil)', async () => {
    const { service, calls, params } = build(0);
    await service.createExpense({ ...dto, onlyIfPending: true });
    expect(calls).toEqual(['kilit', 'say', 'yaz']);
    expect(params).toMatchObject({ s: '2026-12-01', n: '2027-01-01' });
  });

  it('elle girilen ikinci gider engellenmez', async () => {
    const { service, calls } = build(1);
    await service.createExpense(dto);
    expect(calls).toEqual(['yaz']);
  });
});
