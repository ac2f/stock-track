import { ConflictException } from '@nestjs/common';
import { PaymentsService } from './payments.service';

/**
 * "Tahsil ettim" ekranda görülen nakdi kapatır. Ekran açıkken çalışan yeni nakit aldıysa o para da
 * sessizce "teslim edildi" sayılıyordu; artık tutar tutmuyorsa hiçbir şey kapatılmaz.
 */
describe('PaymentsService — çalışan kasası', () => {
  const build = (amounts: number[]) => {
    const pending = amounts.map((amount, i) => ({ id: `p${i}`, amount, settledAt: null as Date | null }));
    const save = jest.fn();
    const service = Object.create(PaymentsService.prototype) as PaymentsService;
    Object.assign(service, {
      assertShopStaff: jest.fn(),
      dataSource: {
        transaction: (cb: (m: unknown) => unknown) => cb({ find: jest.fn().mockResolvedValue(pending), save }),
      },
    });
    return { service, save, pending };
  };

  it('ekranda görülenden fazla nakit varsa kapatmaz, güncel tutarı söyler', async () => {
    const { service, save, pending } = build([100, 500]);
    const err = await service.settleEmployeeCash('u1', { count: 1, total: 100 }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConflictException);
    expect((err as Error).message).toContain('600');
    expect(save).not.toHaveBeenCalled();
    expect(pending.every((p) => p.settledAt === null)).toBe(true);
  });

  it('toplam aynı ama kayıtlar değişmişse de kapatmaz', async () => {
    const { service, save } = build([60, 40]);
    await expect(service.settleEmployeeCash('u1', { count: 1, total: 100 })).rejects.toBeInstanceOf(ConflictException);
    expect(save).not.toHaveBeenCalled();
  });

  it('görülen tutar tutuyorsa (kuruş yuvarlaması dahil) kapatır', async () => {
    const { service, save } = build([0.1, 0.2]);
    await expect(service.settleEmployeeCash('u1', { count: 2, total: 0.3 })).resolves.toMatchObject({ settledCount: 2 });
    expect(save).toHaveBeenCalled();
  });

  it('tutar gönderilmezse (eski sürüm arayüz) eskisi gibi hepsini kapatır', async () => {
    const { service } = build([100, 500]);
    await expect(service.settleEmployeeCash('u1')).resolves.toMatchObject({ settledCount: 2, settledTotal: 600 });
  });
});
