import { RecurringJobsService } from './recurring-jobs.service';

/** Tekrarlayan iş: bir dönem bir kez kuyruğa düşer, ayın günü kaymaz. */
describe('RecurringJobsService', () => {
  function build(over: Record<string, unknown> = {}, affected = 1) {
    const row = { id: 'r1', title: 'Bakım', customerId: 'c1', customer: { id: 'c1' }, quantity: 1, unitPrice: 5, period: 'month', every: 1, nextRunOn: '2027-01-01', active: true, ...over };
    const manager = { update: jest.fn().mockResolvedValue({ affected }) };
    const persist = jest.fn().mockResolvedValue({ id: 'j1' });
    const svc = new RecurringJobsService(
      { findOne: async () => row, find: async () => [row] } as never,
      {} as never,
      { transaction: (cb: (m: unknown) => unknown) => cb(manager) } as never,
      { persist } as never,
      {} as never,
    );
    return { svc, manager, persist };
  }

  it('erken çalıştırılınca ayın günü değişmez', async () => {
    const { svc } = build();
    expect((await svc.runNow('r1', '2026-12-27')).nextRunOn).toBe('2027-02-01');
  });

  it('aynı anda ikinci basış ikinci işi açmaz', async () => {
    const { svc, persist, manager } = build({}, 0);
    await expect(svc.runNow('r1', '2027-01-01')).rejects.toThrow('az önce');
    expect(manager.update).toHaveBeenCalledWith(expect.anything(), { id: 'r1', nextRunOn: '2027-01-01' }, expect.objectContaining({ nextRunOn: '2027-02-01' }));
    expect(persist).not.toHaveBeenCalled();
  });

  it('ekranda görülen dönemin işi bu arada açıldıysa sonraki dönem erkenden açılmaz', async () => {
    const { svc, persist } = build({ nextRunOn: '2027-02-01' });
    await expect(svc.runNow('r1', '2027-01-01', '2027-01-01')).rejects.toThrow('ikinci kez eklenmedi');
    expect(persist).not.toHaveBeenCalled();
    expect((await svc.runNow('r1', '2027-01-01', '2027-02-01')).nextRunOn).toBe('2027-03-01');
  });

  it('bilgileri silinmiş müşteriye iş açılmaz', async () => {
    const { svc, persist } = build({ customer: { id: 'c1', anonymizedAt: new Date() } });
    await expect(svc.runNow('r1', '2027-01-01')).rejects.toThrow('silinmiş');
    expect(await svc.runDue('2027-01-01')).toBe(0);
    expect(persist).not.toHaveBeenCalled();
  });
});
