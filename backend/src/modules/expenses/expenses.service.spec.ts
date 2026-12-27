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
