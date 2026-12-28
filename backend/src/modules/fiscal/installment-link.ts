import type { EntityManager } from 'typeorm';
import { ShopContext } from '../../common/shop/shop-context';
import { toKurus } from '../../common/money/vat-calc';
import { roundMoney } from '../../common/utils/area.util';
import { Installment, InstallmentPlan } from './entities/installment.entity';

/** Taksidin ödeneni değişince "ödendi" günü ve planın bitmişliği yeniden belirlenir; iptal edilmiş plan iptal kalır. */
export async function saveInstallmentPaid(manager: EntityManager, row: Installment, paidAmount: number): Promise<void> {
  row.paidAmount = Math.max(0, roundMoney(paidAmount));
  const done = toKurus(row.paidAmount) >= toKurus(Number(row.amount));
  row.paidAt = done ? (row.paidAt ?? ShopContext.now()) : null;
  await manager.save(row);
  const left = await manager
    .createQueryBuilder(Installment, 'i')
    .where('i.plan_id = :id', { id: row.planId })
    .andWhere('i.paid_amount < i.amount')
    .getCount();
  if (left === 0) await manager.update(InstallmentPlan, { id: row.planId, status: 'active' }, { status: 'completed' });
  else await manager.update(InstallmentPlan, { id: row.planId, status: 'completed' }, { status: 'active' });
}

/**
 * Taksit tahsilatı silinince ya da tutarı düzeltilince taksidin ödeneni de değişir; değişmezse para geri alındığı halde
 * taksit "ödendi" görünür, vadesi gelenlerden düşerdi. Çağıran müşteri satırını önceden kilitler.
 * Taksit yalnız SON tahsilatını bilir: parça parça ödenmiş taksidin önceki tahsilatları buradan izlenemez.
 */
export async function adjustInstallment(manager: EntityManager, paymentId: string, change: number, removed: boolean): Promise<void> {
  const row = await manager.findOne(Installment, { where: { paymentId }, lock: { mode: 'for_no_key_update' } });
  if (!row) return;
  if (removed) row.paymentId = null;
  await saveInstallmentPaid(manager, row, Number(row.paidAmount) + change);
}
