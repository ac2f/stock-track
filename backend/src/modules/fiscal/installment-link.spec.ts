import { ConflictException } from '@nestjs/common';
import { InstallmentsService } from './installments.service';
import { adjustInstallment } from './installment-link';
import { InstallmentPayment, InstallmentPlan } from './entities/installment.entity';

/** Taksit ile tahsilatı birlikte değişir: çift basış ikinci tahsilat yazmaz, silinen tahsilatın taksiti yeniden açılır. */
describe('taksit ↔ tahsilat bağı', () => {
  const build = (row: Record<string, unknown> | null, unpaidLeft = 1) => {
    const updates: unknown[] = [];
    const qb = { where: () => qb, andWhere: () => qb, getCount: async () => unpaidLeft };
    const manager = {
      findOne: jest.fn(async (e: unknown) => (e === InstallmentPlan ? { id: 'pl' } : e === InstallmentPayment ? null : row)),
      findOneOrFail: jest.fn(async () => row),
      save: jest.fn(async (x: unknown) => x),
      createQueryBuilder: () => qb,
      update: jest.fn(async (_e: unknown, where: unknown, patch: unknown) => void updates.push([where, patch])),
    };
    return { manager, updates };
  };

  it('tahsilat silinince taksit yeniden ödenmemiş olur, bitmiş plan açılır', async () => {
    const row = { planId: 'pl', amount: 100, paidAmount: 100, paidAt: new Date(), paymentId: 'p1' };
    const { manager, updates } = build(row);
    await adjustInstallment(manager as never, 'p1', -100, true);
    expect(row).toMatchObject({ paidAmount: 0, paidAt: null, paymentId: null });
    expect(updates).toEqual([[{ id: 'pl', status: 'completed' }, { status: 'active' }]]);
  });

  it('tahsilat azaltılınca ödenen de azalır; taksite bağlı olmayan tahsilat bir şeyi değiştirmez', async () => {
    const row = { planId: 'pl', amount: 100, paidAmount: 100, paidAt: new Date(), paymentId: 'p1' };
    await adjustInstallment(build(row).manager as never, 'p1', -30, false);
    expect(row).toMatchObject({ paidAmount: 70, paidAt: null, paymentId: 'p1' });
    const none = build(null);
    await adjustInstallment(none.manager as never, 'p2', -30, true);
    expect(none.manager.save).not.toHaveBeenCalled();
  });

  it('ekrandaki taksit bu arada ödendiyse ikinci tahsilat yazılmaz', async () => {
    const written: unknown[] = [];
    const { manager } = build({ id: 'i1', planId: 'pl', amount: 100, paidAmount: 100 });
    const payments = {
      create: async (_c: string, dto: unknown, o: { link: { check: (m: unknown) => Promise<void> } }) => {
        await o.link.check(manager);
        written.push(dto);
      },
    };
    const service = new InstallmentsService({} as never, {} as never, {} as never, payments as never);
    jest.spyOn(service, 'findOne').mockResolvedValue({
      status: 'active',
      customerId: 'c1',
      installments: [{ id: 'i1', seq: 1, amount: 100, paidAmount: 0 }],
    } as never);
    await expect(service.pay('pl', 'i1', { method: 'cash' } as never)).rejects.toBeInstanceOf(ConflictException);
    expect(written).toEqual([]);
  });
});
