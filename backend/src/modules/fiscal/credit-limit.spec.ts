import { ConflictException, ForbiddenException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { assertCreditLimit, exceedsCreditLimit } from './credit-limit';
import { dueDateOf } from './fiscal.service';

const mgr = (customer: unknown) => ({ findOne: jest.fn(async () => customer) }) as unknown as EntityManager;

describe('Kredi limiti', () => {
  it('limit yoksa asla aşılmaz; tam limit aşılmış sayılmaz, bir kuruş fazlası aşar', () => {
    expect(exceedsCreditLimit(null, 1e9, 1e9)).toBe(false);
    expect(exceedsCreditLimit(1000, 600, 400)).toBe(false);
    expect(exceedsCreditLimit(1000, 600, 400.01)).toBe(true);
    expect(exceedsCreditLimit(0, 0, 0.01)).toBe(true);
  });

  it('limit altındaki satışa izin verir', async () => {
    await expect(
      assertCreditLimit(mgr({ creditLimit: 1000, currentBalance: 100 }), 'c', 500, { canOverride: false }),
    ).resolves.toBeUndefined();
  });

  it('limit tanımsız müşteride denetlemez', async () => {
    await expect(
      assertCreditLimit(mgr({ creditLimit: null, currentBalance: 1e6 }), 'c', 500, { canOverride: false }),
    ).resolves.toBeUndefined();
  });

  it('aşımda 409 CREDIT_LIMIT_EXCEEDED ve ayrıntı döner', async () => {
    const run = assertCreditLimit(mgr({ creditLimit: 1000, currentBalance: 800 }), 'c', 300, {
      canOverride: true,
    });
    await expect(run).rejects.toBeInstanceOf(ConflictException);
    await run.catch((e: ConflictException) => {
      expect(e.getResponse()).toMatchObject({
        code: 'CREDIT_LIMIT_EXCEEDED',
        creditLimit: 1000,
        balance: 800,
        newBalance: 1100,
        canOverride: true,
      });
    });
  });

  it('yönetici izniyle (override) geçilir', async () => {
    await expect(
      assertCreditLimit(mgr({ creditLimit: 1000, currentBalance: 800 }), 'c', 300, {
        override: true,
        canOverride: true,
      }),
    ).resolves.toBeUndefined();
  });

  it('yönetici olmayan override isteyemez (403)', async () => {
    await expect(
      assertCreditLimit(mgr({ creditLimit: 1000, currentBalance: 800 }), 'c', 300, {
        override: true,
        canOverride: false,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('borcu artırmayan (0 ya da negatif) tutarda denetlemez', async () => {
    const m = mgr({ creditLimit: 1, currentBalance: 100 });
    await assertCreditLimit(m, 'c', 0, { canOverride: false });
    expect(m.findOne).not.toHaveBeenCalled();
  });
});

describe('Vade tarihi', () => {
  it('belge günü + ödeme koşulu; koşul yoksa vadesiz', () => {
    const d = new Date(2026, 0, 31, 10, 0, 0);
    expect(dueDateOf(d, 30)).toBe('2026-03-02');
    expect(dueDateOf(d, 0)).toBeNull();
    expect(dueDateOf(d, null)).toBeNull();
    expect(dueDateOf(d, 60)).toBe('2026-04-01');
    // Türkiye'de 1 Ocak 01:00, sunucuda (UTC) hâlâ 31 Aralık: vade 1 Ocak'tan sayılır.
    expect(dueDateOf(new Date('2026-12-31T22:00:00Z'), 30)).toBe('2027-01-31');
  });
});
