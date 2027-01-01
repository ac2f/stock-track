import { LedgerEntryType } from '../../../common/enums/ledger-entry-type.enum';
import { LedgerSourceType } from '../../../common/enums/ledger-source-type.enum';
import { CustomerLedgerEntry } from '../entities/customer-ledger-entry.entity';
import { CustomerAccountService } from './customer-account.service';

/**
 * Ekstrede bakiye sütunu.
 *
 * Regresyon: `balance_after` hareketin YAZILDIĞI andaki bakiyedir. Geçmiş
 * tarihli bir iş sonradan faturalanınca (11.08 tarihli iş, 12.08 tarihliden
 * sonra deftere girince) bu anlık görüntü kronolojik sırayla uyuşmuyor,
 * ekstre tarihe göre dizilince bakiye 2.379 → 1.665 → 951 → 475 → 2.784 diye
 * zıplıyordu. Ekstre artık bakiyeyi kronolojik sırada yeniden yürütüyor.
 */
describe('CustomerAccountService — ekstrede yürüyen bakiye', () => {
  const CUSTOMER = 'c1';

  /** DB'nin döneceği sıra: occurred_at ASC, created_at ASC. */
  function buildService(rows: Partial<CustomerLedgerEntry>[]) {
    const find = jest.fn(() =>
      Promise.resolve(
        rows.map((r) => ({
          entryType: LedgerEntryType.DEBIT,
          sourceType: LedgerSourceType.PROCESSING,
          ...r,
        })),
      ),
    );
    const service = new CustomerAccountService({ find } as never);
    return { service, find };
  }

  it('kronolojik sırada ister ve bakiyeyi baştan yürütür', async () => {
    // Ekrandaki gerçek senaryo: iki 713,70 (11.08) araya sonradan girmişti.
    const { service, find } = buildService([
      { id: '1', occurredAt: new Date('2026-08-11'), amount: 713.7, balanceAfter: 2379 },
      { id: '2', occurredAt: new Date('2026-08-11'), amount: 713.7, balanceAfter: 1665.3 },
      { id: '3', occurredAt: new Date('2026-08-12'), amount: 475.8, balanceAfter: 951.6 },
      { id: '4', occurredAt: new Date('2026-08-12'), amount: 475.8, balanceAfter: 475.8 },
      { id: '5', occurredAt: new Date('2026-08-14'), amount: 405, balanceAfter: 2784 },
    ]);

    const ledger = await service.listLedger(CUSTOMER);

    expect(find).toHaveBeenCalledWith({
      where: { customerId: CUSTOMER },
      order: { occurredAt: 'ASC', createdAt: 'ASC' },
    });
    // Aşağı doğru artan; son satır güncel bakiyeye eşit.
    expect(ledger.map((e) => Number(e.balanceAfter))).toEqual([
      713.7, 1427.4, 1903.2, 2379, 2784,
    ]);
  });

  it('tahsilat/alacak satırında bakiyeyi düşürür', async () => {
    const { service } = buildService([
      { id: '1', occurredAt: new Date('2026-08-11'), amount: 1000 },
      {
        id: '2',
        occurredAt: new Date('2026-08-12'),
        amount: 400,
        entryType: LedgerEntryType.CREDIT,
        sourceType: LedgerSourceType.PAYMENT,
      },
      { id: '3', occurredAt: new Date('2026-08-13'), amount: 250 },
    ]);

    const ledger = await service.listLedger(CUSTOMER);

    expect(ledger.map((e) => Number(e.balanceAfter))).toEqual([1000, 600, 850]);
  });

  it('aynı gün içinde sıra kayıt anına göredir (yalnız günü yazılan tahsilat, saatli işin önüne geçmez)', async () => {
    // Yalnız gün verilen kayıt 03:00'e düşer; veritabanı sırası onu 14:00'teki işin önüne koyuyordu.
    const at = (hour: string) => new Date(`2026-12-27T${hour}:00+03:00`);
    const { service } = buildService([
      { id: 'eski', occurredAt: new Date('2026-12-20T09:00:00Z'), createdAt: at('08:00'), amount: 500 },
      {
        id: 'kapatma',
        occurredAt: at('03:00'),
        createdAt: at('15:00'),
        amount: 1500,
        entryType: LedgerEntryType.CREDIT,
        sourceType: LedgerSourceType.PAYMENT,
      },
      { id: 'yeni', occurredAt: at('03:00'), createdAt: at('16:00'), amount: 200 },
      { id: 'is', occurredAt: at('14:00'), createdAt: at('14:00'), amount: 1000 },
    ]);

    const ledger = await service.listLedger(CUSTOMER);

    expect(ledger.map((e) => [e.id, Number(e.balanceAfter)])).toEqual([
      ['eski', 500],
      ['is', 1500],
      ['kapatma', 0],
      ['yeni', 200],
    ]);
  });
});

/**
 * Bakiye yeniden hesabı: değişen `balance_after` değerleri satır satır
 * kaydedilmez, tek UPDATE ile yazılır.
 */
describe('CustomerAccountService.recomputeBalances', () => {
  function build(rows: Partial<CustomerLedgerEntry>[]) {
    const customer = { id: 'c1', currentBalance: 0 };
    const repo = {
      find: jest.fn(async () =>
        rows.map((r) => ({ entryType: LedgerEntryType.DEBIT, ...r })),
      ),
      save: jest.fn(),
    };
    const manager = {
      findOne: jest.fn(async () => customer),
      getRepository: jest.fn(() => repo),
      query: jest.fn(async () => []),
      save: jest.fn(async (x: unknown) => x),
    };
    const service = new CustomerAccountService({} as never);
    return { service, manager, repo, customer };
  }

  it('yalnız değişen satırları tek sorguda günceller', async () => {
    const { service, manager, repo, customer } = build([
      { id: 'e1', amount: 100, balanceAfter: 100 },
      { id: 'e2', amount: 50, balanceAfter: 999 },
      { id: 'e3', amount: 30, entryType: LedgerEntryType.CREDIT, balanceAfter: 0 },
    ]);

    const balance = await service.recomputeBalances(manager as never, 'c1');

    expect(balance).toBe(120);
    expect(customer.currentBalance).toBe(120);
    expect(repo.save).not.toHaveBeenCalled();
    expect(manager.query).toHaveBeenCalledTimes(1);
    const [, params] = manager.query.mock.calls[0] as unknown as [string, unknown[]];
    expect(params).toEqual([
      ['e2', 'e3'],
      [150, 120],
    ]);
  });

  it('değişen satır yoksa güncelleme sorgusu atmaz', async () => {
    const { service, manager } = build([{ id: 'e1', amount: 100, balanceAfter: 100 }]);
    await service.recomputeBalances(manager as never, 'c1');
    expect(manager.query).not.toHaveBeenCalled();
    expect(manager.save).toHaveBeenCalledTimes(1);
  });
});

/** Aynı müşterinin iki işi aynı anda silinince satır önce silinip müşteri sonra kilitleniyor, işlemlerden biri düşüyordu. */
describe('CustomerAccountService — kilit sırası', () => {
  const build = () => {
    const log: string[] = [];
    const repo = {
      find: async () => ['c2', 'c1', 'c2'].map((customerId, i) => ({ id: `e${i}`, customerId, amount: 1 })),
      delete: async () => (log.push('sil'), { affected: 3 }),
      save: async () => void log.push('yaz'),
    };
    const manager = {
      getRepository: () => repo,
      findOne: async (_e: unknown, o: { where: { id: string }; lock?: { mode: string } }) => void log.push(`${o.lock?.mode} ${o.where.id}`),
    };
    return { log, manager: manager as never, service: new CustomerAccountService({} as never) };
  };
  const locks = ['for_no_key_update c1', 'for_no_key_update c2'];

  it('silmeden önce müşteriler kimlik sırasıyla kilitlenir', async () => {
    const { log, manager, service } = build();
    await service.removeBySource(manager, LedgerSourceType.PROCESSING, 's1');
    expect(log).toEqual([...locks, 'sil']);
  });

  it('düzeltmeden önce de kilitlenir', async () => {
    const { log, manager, service } = build();
    await service.updateBySource(manager, LedgerSourceType.PROCESSING, 's1', { amount: { amount: 2, base: 2 } });
    expect(log).toEqual([...locks, 'yaz', 'yaz', 'yaz']);
  });
});
