import { ForbiddenException } from '@nestjs/common';
import { LedgerSourceType } from '../../../common/enums/ledger-source-type.enum';
import { PaymentMethod } from '../../../common/enums/payment-method.enum';
import { UserRole } from '../../../common/enums/user-role.enum';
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
          [...discounts, ...overpays].filter(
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
});
