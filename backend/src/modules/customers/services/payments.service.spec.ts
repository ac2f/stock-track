import { ForbiddenException } from '@nestjs/common';
import { ShopContext } from '../../../common/shop/shop-context';
import { LedgerSourceType } from '../../../common/enums/ledger-source-type.enum';
import { PaymentMethod } from '../../../common/enums/payment-method.enum';
import { UserRole } from '../../../common/enums/user-role.enum';
import {
  BankTransaction,
  BankTxMatchType,
  BankTxStatus,
} from '../../bank-reconciliation/entities/bank-transaction.entity';
import { Payment } from '../entities/payment.entity';
import { PaymentsService } from './payments.service';

/**
 * Yanlışlıkla girilen tahsilatın/borç kapatmanın GERİ ALINABİLMESİ.
 *
 * Regresyon: "borç kapa" ile alınan tahsilatta kalan fark ayrı bir İNDİRİM
 * hareketi olarak yazılıyordu ama ödemeye bağlı değildi; ödeme silinince
 * indirim defterde kalıyor, borç geri gelmiyordu.
 */
describe('PaymentsService — ödeme geri alma', () => {
  const CUSTOMER = 'c1';
  const PAYMENT_ID = 'p1';

  type Movement = {
    customerId: string;
    amount: number;
    sourceType: LedgerSourceType;
    sourceId?: string;
  };

  function buildService(
    opts: {
      creditBalances?: number[];
      discounts?: { amount: number }[];
      overpays?: { amount: number }[];
      /** Kilit altında okunan güncel bakiye. */
      lockedBalance?: number;
      /** Defterde duran tahsilat tutarı (ödeme kaydı okunduktan sonra değişmiş olabilir). */
      ledgerPayment?: number;
    } = {},
  ) {
    const credits: Movement[] = [];
    const removed: { sourceType: LedgerSourceType; sourceId: string }[] = [];
    const deleted: unknown[] = [];
    const balances = [...(opts.creditBalances ?? [])];
    // Ödemeye bağlı indirim hareketleri (borç kapatma) için sahte defter.
    type FakeDiscount = {
      id: string;
      amount: number;
      occurredAt: Date;
      description: string;
      sourceType: LedgerSourceType;
      removed?: boolean;
    };
    const discounts: FakeDiscount[] = (opts.discounts ?? []).map((d, i) => ({
      id: `d${i}`,
      occurredAt: new Date(),
      description: '',
      sourceType: LedgerSourceType.DISCOUNT,
      ...d,
    }));
    const overpays: FakeDiscount[] = (opts.overpays ?? []).map((d, i) => ({
      id: `o${i}`,
      occurredAt: new Date(),
      description: '',
      sourceType: LedgerSourceType.MANUAL_ADJUSTMENT,
      ...d,
    }));
    const debits: Movement[] = [];
    const ledgerRepo = {
      find: jest.fn(({ where }: { where: { sourceType: LedgerSourceType } }) =>
        Promise.resolve(
          where.sourceType === LedgerSourceType.PAYMENT
            ? opts.ledgerPayment != null
              ? [{ id: 'l1', amount: opts.ledgerPayment }]
              : []
            : [...discounts, ...overpays].filter(
                (d) => !d.removed && d.sourceType === where.sourceType,
              ),
        ),
      ),
      save: jest.fn((e: unknown) => Promise.resolve(e)),
      remove: jest.fn((e: FakeDiscount | FakeDiscount[]) => {
        for (const row of Array.isArray(e) ? e : [e]) row.removed = true;
        return Promise.resolve(e);
      }),
    };

    const accountService = {
      lockBalance: jest.fn(() => Promise.resolve(opts.lockedBalance ?? 100)),
      lockBalances: jest.fn(() => Promise.resolve({ TRY: opts.lockedBalance ?? 100 })),
      applyCredit: jest.fn((_m: unknown, mv: Movement) => {
        credits.push(mv);
        return Promise.resolve(balances.shift() ?? 0);
      }),
      applyDebit: jest.fn((_m: unknown, mv: Movement) => {
        debits.push(mv);
        return Promise.resolve(0);
      }),
      removeBySource: jest.fn(
        (_m: unknown, sourceType: LedgerSourceType, sourceId: string) => {
          removed.push({ sourceType, sourceId });
          return Promise.resolve(1);
        },
      ),
      recomputeBalances: jest.fn(() => Promise.resolve(250)),
      updateBySource: jest.fn(() => Promise.resolve()),
    };

    let seq = 0;
    const manager = {
      create: (_entity: unknown, data: Record<string, unknown>) => ({ ...data }),
      save: (entity: Record<string, unknown>) => {
        if (!entity.id) entity.id = `saved-${++seq}`;
        return Promise.resolve(entity);
      },
      delete: (entity: unknown, criteria: unknown) => {
        deleted.push({ entity, criteria });
        return Promise.resolve({ affected: 1 });
      },
      getRepository: () => ledgerRepo,
      // Kilit altında yeniden okunan ödeme; taksite bağlı değildir.
      findOne: jest.fn((entity: unknown): Promise<unknown> => (entity === Payment ? paymentsRepo.findOne() : Promise.resolve(null))),
      update: jest.fn(() => Promise.resolve({ affected: 1 })),
    };

    const paymentsRepo = {
      findOne: jest.fn(),
    };

    const service = new PaymentsService(
      paymentsRepo as never,
      {} as never, // ledgerRepo (bu testlerde kullanılmıyor)
      accountService as never,
      { findOne: jest.fn(() => Promise.resolve({ id: 'u1' })) } as never,
      { findOne: jest.fn(() => Promise.resolve({ id: 'b1' })) } as never,
      {
        baseCurrency: 'TRY',
        rates: jest.fn(() => Promise.resolve({ TRY: 1, USD: 42 })),
        convert: jest.fn((amount: number) =>
          Promise.resolve({ amount, rate: 1 }),
        ),
      } as never,
      { emit: jest.fn() } as never,
      {
        transaction: (cb: (m: unknown) => Promise<unknown>) => cb(manager),
      } as never,
      { get: jest.fn(() => 'TRY') } as never,
    );

    return {
      service,
      paymentsRepo,
      accountService,
      credits,
      removed,
      deleted,
      discounts,
      overpays,
      debits,
      manager,
    };
  }

  /** Belirtilen gün kadar eski kaydedilmiş borç kapatma ödemesi. */
  const payment = (ageDays: number, baseAmount = 60): Payment =>
    ({
      id: PAYMENT_ID,
      customerId: CUSTOMER,
      isDebtClose: true,
      method: PaymentMethod.CARD,
      amount: baseAmount,
      baseAmount,
      currency: 'TRY',
      paymentDate: new Date(),
      createdAt: new Date(Date.now() - ageDays * 24 * 60 * 60 * 1000),
    }) as Payment;

  it('borç kapatma indirimini ödemeye bağlar (geri alınabilsin diye)', async () => {
    // Tahsilat sonrası 40 TL borç kalıyor → tamamı indirim yazılmalı.
    const { service, credits } = buildService({ creditBalances: [40, 0] });

    await service.create(CUSTOMER, {
      amount: 60,
      method: PaymentMethod.CARD,
      closeDebt: true,
    } as never);

    expect(credits).toHaveLength(2);
    expect(credits[0].sourceType).toBe(LedgerSourceType.PAYMENT);
    const discount = credits[1];
    expect(discount.sourceType).toBe(LedgerSourceType.DISCOUNT);
    expect(discount.amount).toBe(40);
    // Kritik: indirim, ödemenin id'sine bağlı olmalı.
    expect(discount.sourceId).toBe(credits[0].sourceId);
  });

  it('bu arada silinmiş ödeme düzeltilirse yeniden yazılmaz', async () => {
    const { service, paymentsRepo, manager, accountService } = buildService();
    paymentsRepo.findOne.mockResolvedValueOnce(payment(0)).mockResolvedValue(null);
    await expect(service.update(CUSTOMER, PAYMENT_ID, { amount: 5 } as never)).rejects.toThrow('Ödeme bulunamadı');
    expect(manager.findOne).toHaveBeenCalled();
    expect(accountService.updateBySource).not.toHaveBeenCalled();
  });

  it('ödeme bu arada başkasınca düzeltildiyse yeni hâli üstüne düzeltilir', async () => {
    const { service, paymentsRepo, accountService } = buildService();
    const old = { ...payment(0), updatedAt: new Date(1), note: 'eski' };
    const fresh = { ...payment(0), updatedAt: new Date(2), note: 'yeni', paymentDate: new Date('2026-12-02') };
    paymentsRepo.findOne.mockResolvedValueOnce(old).mockResolvedValue(fresh);
    const res = await service.update(CUSTOMER, PAYMENT_ID, { amount: 5 } as never);
    expect(res.payment).toMatchObject({ amount: 5, note: 'yeni', paymentDate: fresh.paymentDate });
    expect(old.amount).not.toBe(5);
    expect(accountService.updateBySource).toHaveBeenCalledTimes(1);
  });

  it('ödemeyi silerken bağlı borç kapatma indirimini de geri alır', async () => {
    const { service, paymentsRepo, removed, deleted } = buildService();
    paymentsRepo.findOne.mockResolvedValue(payment(0));

    const result = await service.remove(CUSTOMER, PAYMENT_ID);

    expect(removed).toEqual([
      { sourceType: LedgerSourceType.PAYMENT, sourceId: PAYMENT_ID },
      { sourceType: LedgerSourceType.DISCOUNT, sourceId: PAYMENT_ID },
      { sourceType: LedgerSourceType.MANUAL_ADJUSTMENT, sourceId: PAYMENT_ID },
    ]);
    expect(deleted).toEqual([
      { entity: Payment, criteria: { id: PAYMENT_ID } },
    ]);
    expect(result.currentBalance).toBe(250);
  });

  it('borç kapatma tahsilatı düzeltilince indirimi ters yönde dengeler', async () => {
    // 60 tahsilat + 40 indirim = 100 borç. Tahsilat 80'e çıkarsa indirim 20 olur.
    const { service, paymentsRepo, discounts } = buildService({
      discounts: [{ amount: 40 }],
    });
    paymentsRepo.findOne.mockResolvedValue(payment(0, 60));

    await service.update(CUSTOMER, PAYMENT_ID, { amount: 80 });

    expect(discounts[0].amount).toBe(20);
    expect(discounts[0].removed).toBeUndefined();
  });

  it('tahsilat borcun tamamını karşılarsa indirimi tamamen kaldırır', async () => {
    const { service, paymentsRepo, discounts } = buildService({
      discounts: [{ amount: 40 }],
    });
    paymentsRepo.findOne.mockResolvedValue(payment(0, 60));

    await service.update(CUSTOMER, PAYMENT_ID, { amount: 100 });

    expect(discounts[0].removed).toBe(true);
  });

  it('fazla ödemede borç kapatma: alacak bırakmaz, farkı ödemeye bağlı düzeltmeyle sıfırlar', async () => {
    // 100 borca 120 tahsilat → bakiye -20; "borç kapat" ile 20 borç düzeltmesi.
    const { service, credits, debits } = buildService({ creditBalances: [-20] });

    await service.create(CUSTOMER, {
      amount: 120,
      method: PaymentMethod.CASH,
      receivedById: 'u1',
      closeDebt: true,
    } as never);

    expect(credits).toHaveLength(1);
    expect(credits[0].amount).toBe(120);
    expect(debits).toHaveLength(1);
    expect(debits[0].sourceType).toBe(LedgerSourceType.MANUAL_ADJUSTMENT);
    expect(debits[0].amount).toBe(20);
    expect(debits[0].sourceId).toBe(credits[0].sourceId);
  });

  it('borç kapatmasız fazla ödeme alacak bakiyesi olarak kalır', async () => {
    const { service, debits } = buildService({ creditBalances: [-20] });
    await service.create(CUSTOMER, {
      amount: 120,
      method: PaymentMethod.CARD,
    } as never);
    expect(debits).toHaveLength(0);
  });

  it('tahsilat borcu aşacak şekilde düzeltilirse indirim yerine fazla ödeme düzeltmesi yazılır', async () => {
    // 60 + 40 indirim = 100. Tahsilat 130 olursa indirim kalkar, 30 düzeltme oluşur.
    const { service, paymentsRepo, discounts, debits } = buildService({
      discounts: [{ amount: 40 }],
    });
    paymentsRepo.findOne.mockResolvedValue(payment(0, 60));

    await service.update(CUSTOMER, PAYMENT_ID, { amount: 130 });

    expect(discounts[0].removed).toBe(true);
    expect(debits).toHaveLength(1);
    expect(debits[0].amount).toBe(30);
    expect(debits[0].sourceType).toBe(LedgerSourceType.MANUAL_ADJUSTMENT);
  });

  it('fazla ödeme düzeltmesi tahsilat azalınca küçülür', async () => {
    // 120 tahsilat + 20 düzeltme = 100. Tahsilat 110'a inerse düzeltme 10.
    const { service, paymentsRepo, overpays } = buildService({
      overpays: [{ amount: 20 }],
    });
    paymentsRepo.findOne.mockResolvedValue(payment(0, 120));

    await service.update(CUSTOMER, PAYMENT_ID, { amount: 110 });

    expect(overpays[0].amount).toBe(10);
    expect(overpays[0].removed).toBeUndefined();
  });

  it('borç kapatmada yalnız tarih düzeltilince bağlı indirim de yeni güne taşınır', async () => {
    const { service, paymentsRepo, discounts } = buildService({ discounts: [{ amount: 40 }] });
    paymentsRepo.findOne.mockResolvedValue(payment(0, 60));

    await service.update(CUSTOMER, PAYMENT_ID, { paymentDate: '2026-12-10' });

    expect(discounts[0].amount).toBe(40);
    expect(discounts[0].occurredAt.toISOString().slice(0, 10)).toBe('2026-12-10');
  });

  it('aynı anda iki düzeltme: indirim, kaydın eski haline göre değil defterdeki tutara göre dengelenir', async () => {
    // 60 + 40 = 100 borç. Diğer düzeltme bu arada 80 + 20 yaptı; bizimki 90 yazarsa indirim 10 olmalı.
    const { service, paymentsRepo, discounts } = buildService({ discounts: [{ amount: 20 }], ledgerPayment: 80 });
    paymentsRepo.findOne.mockResolvedValue(payment(0, 60));

    await service.update(CUSTOMER, PAYMENT_ID, { amount: 90 });

    expect(discounts[0].amount).toBe(10);
  });

  // Eskiden yöntemi değiştirmek "çalışan / banka hesabı belirtilemez" diye reddediliyor, alan çalışanı
  // değiştirmek ise yüklü ilişki yüzünden kaydedilmeden "tamam" dönüyordu.
  it('yöntem değişince eski yöntemin alanları temizlenir', async () => {
    const { service, paymentsRepo } = buildService();
    const p = { ...payment(0), isDebtClose: false, method: PaymentMethod.CASH, receivedById: 'u1', receivedBy: { id: 'u1' } } as Payment;
    paymentsRepo.findOne.mockResolvedValue(p);

    await service.update(CUSTOMER, PAYMENT_ID, { method: PaymentMethod.BANK_TRANSFER, bankAccountId: 'b1' });
    expect(p).toMatchObject({ method: PaymentMethod.BANK_TRANSFER, bankAccountId: 'b1', receivedById: null });

    await service.update(CUSTOMER, PAYMENT_ID, { method: PaymentMethod.CARD, cardBusinessName: 'POS' });
    expect(p).toMatchObject({ cardBusinessName: 'POS', bankAccountId: null, receivedById: null });

    await service.update(CUSTOMER, PAYMENT_ID, { method: PaymentMethod.CASH, receivedById: 'u1' });
    expect(p).toMatchObject({ cardBusinessName: null, bankAccountId: null, receivedById: 'u1' });
  });

  it('alan çalışan değişince yüklü eski çalışan yeni kimliği ezmez', async () => {
    const { service, paymentsRepo } = buildService();
    const p = { ...payment(0), isDebtClose: false, method: PaymentMethod.CASH, receivedById: 'u1', receivedBy: { id: 'u1' } } as Payment;
    paymentsRepo.findOne.mockResolvedValue(p);
    await service.update(CUSTOMER, PAYMENT_ID, { receivedById: 'u2' });
    expect(p.receivedById).toBe('u2');
    expect(p.receivedBy).toBeUndefined();
  });

  it('ikinci borç kapatma, borç bu arada kapandıysa tahsilat yazmaz', async () => {
    const { service, credits } = buildService({ lockedBalance: 0 });
    await expect(
      service.create(CUSTOMER, { amount: 60, method: PaymentMethod.CARD, closeDebt: true } as never, {
        requireDebt: true,
      }),
    ).rejects.toThrow('kapatılacak borcu yok');
    expect(credits).toHaveLength(0);
  });

  it('silinen tahsilata bağlı banka hareketi yeniden bekleyenlere döner', async () => {
    const { service, paymentsRepo, manager } = buildService();
    paymentsRepo.findOne.mockResolvedValue(payment(0));

    await service.remove(CUSTOMER, PAYMENT_ID);

    expect(manager.update).toHaveBeenCalledWith(
      BankTransaction,
      { matchType: BankTxMatchType.PAYMENT, matchId: PAYMENT_ID, status: BankTxStatus.MATCHED },
      expect.objectContaining({ status: BankTxStatus.UNMATCHED, matchId: null }),
    );
  });

  describe("KDV'li tahsilat", () => {
    it('para tam kaydedilir, cariden yalnız KDV hariç kısım düşer (1200 → 1000)', async () => {
      const { service, credits } = buildService({ creditBalances: [1000] });
      const res = await service.create(CUSTOMER, {
        amount: 1200,
        vatRate: 20,
        method: PaymentMethod.CASH,
        receivedById: 'u1',
      } as never);
      expect(credits).toHaveLength(1);
      expect(credits[0].amount).toBe(1000);
      expect((credits[0] as unknown as { description: string }).description).toBe(
        'Nakit tahsilat — KDV dahil 1.200,00 (KDV %20: 200,00)',
      );
      expect(res.payment).toMatchObject({ amount: 1200, baseAmount: 1200, vatRate: 20, ledgerAmount: 1000 });
      expect(res.currentBalance).toBe(1000);
    });

    it('oran 0/boşsa davranış değişmez', async () => {
      const { service, credits } = buildService({ creditBalances: [800] });
      const res = await service.create(CUSTOMER, { amount: 1200, vatRate: 0, method: PaymentMethod.CARD } as never);
      expect(credits[0].amount).toBe(1200);
      expect(res.payment.vatRate).toBeNull();
      expect(res.payment.ledgerAmount).toBeNull();
    });

    it('para çıkışında kabul edilmez', async () => {
      const { service } = buildService();
      await expect(
        service.create(CUSTOMER, { amount: 100, vatRate: 20, direction: 'outgoing', method: PaymentMethod.CARD } as never),
      ).rejects.toThrow("KDV'li");
    });

    it("borç kapatma: indirim KDV hariç tahsilata göre dengelenir (oran kaldırılınca indirim küçülür)", async () => {
      // 2000 borç: 1200 KDV'li → 1000 düşer + 1000 indirim. KDV'siz yapılırsa 1200 + 800.
      const { service, paymentsRepo, discounts, accountService } = buildService({ discounts: [{ amount: 1000 }] });
      paymentsRepo.findOne.mockResolvedValue({
        ...payment(0, 1200),
        direction: 'incoming',
        vatRate: '20.00',
        ledgerAmount: '1000.00',
      } as never);
      await service.update(CUSTOMER, PAYMENT_ID, { vatRate: 0 });
      expect(discounts[0].amount).toBe(800);
      const patch = (accountService.updateBySource.mock.calls as unknown as unknown[][])[0][3] as { amount: number };
      expect(patch.amount).toEqual({ amount: 1200, base: 1200 });
    });

    it('oran verilmeden tutar düzeltilirse kayıtlı oran korunur', async () => {
      const { service, paymentsRepo, accountService } = buildService();
      paymentsRepo.findOne.mockResolvedValue({
        ...payment(0, 1200),
        isDebtClose: false,
        direction: 'incoming',
        vatRate: '20.00',
        ledgerAmount: '1000.00',
      } as never);
      await service.update(CUSTOMER, PAYMENT_ID, { amount: 600 });
      const patch = (accountService.updateBySource.mock.calls as unknown as unknown[][])[0][3] as {
        amount: number;
        description: string;
      };
      expect(patch.amount).toEqual({ amount: 500, base: 500 });
      expect(patch.description).toContain('KDV %20: 100,00');
    });
  });

  it('çalışan eski ödemeyi silemez, işletme sahibi silebilir', async () => {
    const { service, paymentsRepo } = buildService();
    paymentsRepo.findOne.mockResolvedValue(payment(10));

    await expect(
      service.remove(CUSTOMER, PAYMENT_ID, UserRole.EMPLOYEE),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await expect(
      service.remove(CUSTOMER, PAYMENT_ID, UserRole.OWNER),
    ).resolves.toEqual({ currentBalance: 250 });
  });

  it('yerel sunucudan geç aktarılan silmede süre, silmenin yapıldığı ana göre ölçülür', async () => {
    const { service, paymentsRepo } = buildService();
    paymentsRepo.findOne.mockResolvedValue(payment(10));
    const at = (daysAgo: number) =>
      ShopContext.run(
        { sync: { replay: { replicaId: 'r', actor: 'user', occurredAt: new Date(Date.now() - daysAgo * 86_400_000), clientIds: {}, docNos: {} } } },
        () => service.remove(CUSTOMER, PAYMENT_ID, UserRole.EMPLOYEE),
      );
    // Ödeme 10 gün önce; 9 gün önce (1 günlükken) silinmiş, bağlantı bugün gelmiş.
    await expect(at(9)).resolves.toEqual({ currentBalance: 250 });
    // 5 günlükken silinmek istenmiş: yerelde de merkezde de olmaz.
    await expect(at(5)).rejects.toBeInstanceOf(ForbiddenException);
  });
});

/** Gün süzgeci Türkiye gününe göredir ve bitiş gününün tamamını kapsar (sunucu Docker'da UTC'dir). */
describe('PaymentsService — tarih süzgeci', () => {
  it("çapraz sorguda bitiş günü dahildir", async () => {
    const params: Record<string, unknown> = {};
    const qb: Record<string, unknown> = { getMany: jest.fn(() => Promise.resolve([])) };
    for (const m of ['leftJoinAndSelect', 'orderBy', 'take']) qb[m] = jest.fn(() => qb);
    qb.andWhere = jest.fn((_sql: string, p?: Record<string, unknown>) => {
      Object.assign(params, p);
      return qb;
    });
    const service = new PaymentsService(
      { createQueryBuilder: () => qb } as never,
      ...([{}, {}, {}, {}, {}, {}, {}] as never[] as [never, never, never, never, never, never, never]),
      { get: () => 'TRY' } as never,
    );

    await service.query({ from: '2026-12-27', to: '2026-12-27' });

    expect((params.from as Date).toISOString()).toBe('2026-12-26T21:00:00.000Z');
    expect((params.to as Date).toISOString()).toBe('2026-12-27T20:59:59.999Z');
  });
});
