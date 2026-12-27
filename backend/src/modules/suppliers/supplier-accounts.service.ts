import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ShopContext } from '../../common/shop/shop-context';
import { trDay } from '../../common/utils/tr-day.util';
import type { CreateSupplierPaymentDto } from './dto/supplier-payment.dto';
import { SupplierPayment } from './entities/supplier-payment.entity';
import { Supplier } from './entities/supplier.entity';
import { SupplierBalance, supplierBalances } from './supplier-balance';

/**
 * Tedarikçi borcu: "borç yaz" ile girilen alımlar eksi ödemeler. Borç ayrıca saklanmaz, alımdan okunur; alım
 * düzeltilince ya da geri alınınca borç da değişir. Tevkifat tedarikçiye değil vergi dairesine ödenir, borçtan düşülür.
 */
@Injectable()
export class SupplierAccountsService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  /** Borcu ya da ödemesi olan tedarikçiler. */
  async accounts(supplierId?: string): Promise<{ supplierId: string; balances: SupplierBalance[] }[]> {
    const args = [ShopContext.requireShopId(), supplierId ?? null];
    const debts: { sid: string; currency: string; amount: string; due: string | null }[] = await this.ds.query(
      `SELECT supplier_id AS sid, currency, (total_amount - withholding_total) AS amount, due_date::text AS due
         FROM purchase_orders
        WHERE shop_id = $1 AND deleted_at IS NULL AND on_credit AND ($2::uuid IS NULL OR supplier_id = $2::uuid)`,
      args,
    );
    const payments: { sid: string; currency: string; amount: string }[] = await this.ds.query(
      `SELECT supplier_id AS sid, currency, SUM(amount) AS amount FROM supplier_payments
        WHERE shop_id = $1 AND deleted_at IS NULL AND ($2::uuid IS NULL OR supplier_id = $2::uuid)
        GROUP BY supplier_id, currency`,
      args,
    );
    const by = new Map<string, { debts: Parameters<typeof supplierBalances>[0]; payments: { currency: string; amount: number }[] }>();
    const of = (id: string) => by.get(id) ?? by.set(id, { debts: [], payments: [] }).get(id)!;
    for (const d of debts) of(d.sid).debts.push({ currency: d.currency, amount: Number(d.amount), dueDate: d.due });
    for (const p of payments) of(p.sid).payments.push({ currency: p.currency, amount: Number(p.amount) });
    return [...by].map(([id, x]) => ({ supplierId: id, balances: supplierBalances(x.debts, x.payments) }));
  }

  /** Borç ya da alacak dururken tedarikçi silinirse hesap ekrandan kaybolurdu. */
  async assertSettled(supplierId: string): Promise<void> {
    const [acc] = await this.accounts(supplierId);
    if (acc?.balances.some((b) => b.balance !== 0)) {
      throw new ConflictException('Bu tedarikçinin kapanmamış hesabı var. Önce borcu ödeyin ya da yanlış kaydı düzeltin.');
    }
  }

  async payments(supplierId: string): Promise<SupplierPayment[]> {
    await this.supplier(supplierId);
    return this.ds.getRepository(SupplierPayment).find({ where: { supplierId }, order: { paidOn: 'DESC', createdAt: 'DESC' }, take: 100 });
  }

  async pay(supplierId: string, dto: CreateSupplierPaymentDto, userId: string): Promise<SupplierPayment> {
    await this.supplier(supplierId);
    const today = trDay(ShopContext.now());
    const paidOn = dto.paidOn ?? today;
    if (paidOn > today) throw new BadRequestException('Ödeme tarihi bugünden sonra olamaz.');
    const repo = this.ds.getRepository(SupplierPayment);
    return repo.save(
      repo.create({
        supplierId,
        amount: dto.amount,
        currency: dto.currency ?? 'TRY',
        paidOn,
        note: dto.note?.trim() || null,
        createdById: userId,
      }),
    );
  }

  async removePayment(supplierId: string, id: string): Promise<void> {
    const repo = this.ds.getRepository(SupplierPayment);
    const row = await repo.findOne({ where: { id, supplierId } });
    if (!row) throw new NotFoundException('Ödeme bulunamadı.');
    await repo.softRemove(row);
  }

  private async supplier(id: string): Promise<void> {
    if (!(await this.ds.getRepository(Supplier).findOne({ where: { id } }))) throw new NotFoundException('Tedarikçi bulunamadı.');
  }
}
