import { ConflictException, ForbiddenException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Customer } from '../customers/entities/customer.entity';
import { Balances, LEDGER_CURRENCY, balancesOf } from '../../common/money/currency';
import { roundMoney } from '../../common/utils/area.util';

export interface CreditCheckOptions {
  /** İstekte "limit aşımına rağmen devam" denmiş mi. */
  override?: boolean;
  /** İsteği yapan yönetici/sahip mi (yalnız onlar limiti aşabilir). */
  canOverride: boolean;
  /** Birden çok birimdeki bakiyenin hesap birimindeki toplamı (güncel kurla). */
  totalOf?: (b: Balances) => Promise<number>;
}

/** Limit hesabı (saf): yeni bakiye limiti aşıyor mu? Limit yoksa (null/0 değil, boş) asla. */
export function exceedsCreditLimit(
  limit: number | null | undefined,
  balance: number,
  addition: number,
): boolean {
  if (limit == null) return false;
  return roundMoney(balance + addition) > roundMoney(limit);
}

/**
 * Kredi limiti denetimi (docs/MALI.md § Kredi limiti). `addition` borcu artıran baz tutardır.
 * Aşılırsa 409 (`CREDIT_LIMIT_EXCEEDED`) döner: arayüz uyarıyı gösterir; yönetici/sahip `creditOverride`
 * ile yeniden gönderirse geçilir. Yönetici olmayan override isterse 403.
 * Müşteri satırı kilitlenir: eşzamanlı iki satış aynı boşluğu iki kez kullanamaz.
 */
export async function assertCreditLimit(
  manager: EntityManager,
  customerId: string,
  addition: number,
  opts: CreditCheckOptions,
): Promise<void> {
  if (addition <= 0) return;
  const customer = await manager.findOne(Customer, {
    where: { id: customerId },
    lock: { mode: 'for_no_key_update' },
  });
  if (!customer || customer.creditLimit == null) return;
  const all = balancesOf(customer);
  const foreign = Object.keys(all).some((c) => c !== LEDGER_CURRENCY);
  const balance = foreign && opts.totalOf ? await opts.totalOf(all) : Number(customer.currentBalance);
  const limit = Number(customer.creditLimit);
  if (!exceedsCreditLimit(limit, balance, addition)) return;
  if (opts.override) {
    if (!opts.canOverride) {
      throw new ForbiddenException('Kredi limitini yalnız işletme yöneticisi aşabilir.');
    }
    return;
  }
  throw new ConflictException({
    statusCode: 409,
    code: 'CREDIT_LIMIT_EXCEEDED',
    message: `Kredi limiti aşılıyor: limit ${limit.toFixed(2)}, mevcut bakiye ${balance.toFixed(2)}, yeni bakiye ${roundMoney(balance + addition).toFixed(2)}. Yönetici izniyle devam edilebilir.`,
    creditLimit: limit,
    balance,
    newBalance: roundMoney(balance + addition),
    canOverride: opts.canOverride,
  });
}
