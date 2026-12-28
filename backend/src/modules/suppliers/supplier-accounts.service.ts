import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In } from 'typeorm';
import { ShopContext } from '../../common/shop/shop-context';
import { roundMoney } from '../../common/utils/area.util';
import { trDay } from '../../common/utils/tr-day.util';
import type { CreateSupplierPaymentDto } from './dto/supplier-payment.dto';
import { SupplierPayment } from './entities/supplier-payment.entity';
import { Supplier } from './entities/supplier.entity';
import { openDues, StatementRow, SupplierBalance, SupplierDebt, supplierBalances, withRunningBalance } from './supplier-balance';

async function loadAccounts(db: Pick<EntityManager, 'query'>, supplierId?: string): Promise<Map<string, { debts: SupplierDebt[]; payments: { currency: string; amount: number }[] }>> {
  const args = [ShopContext.requireShopId(), supplierId ?? null];
  const debts: { sid: string; currency: string; amount: string; due: string | null }[] = await db.query(
    `SELECT supplier_id AS sid, currency, (total_amount - withholding_total) AS amount, due_date::text AS due
       FROM purchase_orders
      WHERE shop_id = $1 AND deleted_at IS NULL AND on_credit AND ($2::uuid IS NULL OR supplier_id = $2::uuid)`,
    args,
  );
  const manual: { sid: string; kind: string; currency: string; amount: string }[] = await db.query(
    `SELECT supplier_id AS sid, kind, currency, SUM(amount) AS amount FROM supplier_payments
      WHERE shop_id = $1 AND deleted_at IS NULL AND ($2::uuid IS NULL OR supplier_id = $2::uuid)
      GROUP BY supplier_id, kind, currency`,
    args,
  );
  const by = new Map<string, { debts: SupplierDebt[]; payments: { currency: string; amount: number }[] }>();
  const of = (id: string) => by.get(id) ?? by.set(id, { debts: [], payments: [] }).get(id)!;
  for (const d of debts) of(d.sid).debts.push({ currency: d.currency, amount: Number(d.amount), dueDate: d.due });
  for (const m of manual) {
    if (m.kind === 'opening') of(m.sid).debts.push({ currency: m.currency, amount: Number(m.amount), dueDate: null, opening: true });
    else of(m.sid).payments.push({ currency: m.currency, amount: Number(m.amount) });
  }
  return by;
}

/** Alım ve ödeme yazılırken tedarikçi durur: aynı anda silinirse borç hiçbir ekranda görünmezdi. */
export async function requireSupplier(manager: EntityManager, id: string): Promise<Supplier> {
  const supplier = await manager.findOne(Supplier, { where: { id }, lock: { mode: 'pessimistic_read' } });
  if (!supplier) throw new NotFoundException('Tedarikçi bulunamadı. Silinmiş olabilir; listeden yeniden seçin.');
  return supplier;
}

/**
 * Hesabı kapanınca silinmiş tedarikçinin eski alımı düzeltilir ya da geri alınırsa hesap yeniden açılır. Tedarikçi listeye
 * geri gelir; gelmezse borç toplamda görünür ama ödenecek yeri olmaz. Geri gelenlerin adını döner. Satır kilitlenir: aynı
 * anda başlayan silme, bu değişiklik kaydedilene kadar bekler ve yeni hesabı görür.
 */
export async function reopenUnsettled(manager: EntityManager, ids: string[]): Promise<string[]> {
  const names: string[] = [];
  for (const id of [...new Set(ids)].sort()) {
    const supplier = await manager.findOne(Supplier, { where: { id }, withDeleted: true, lock: { mode: 'pessimistic_write' } });
    if (!supplier?.deletedAt) continue;
    const acc = (await loadAccounts(manager, id)).get(id);
    if (!acc || supplierBalances(acc.debts, acc.payments).every((b) => b.balance === 0)) continue;
    supplier.deletedAt = null;
    await manager.save(supplier);
    names.push(supplier.name);
  }
  return names;
}

/**
 * Tedarikçi borcu: açılış borcu artı "borç yaz" ile girilen alımlar eksi ödemeler. Borç ayrıca saklanmaz, alımdan okunur; alım
 * düzeltilince ya da geri alınınca borç da değişir. Tevkifat tedarikçiye değil vergi dairesine ödenir, borçtan düşülür.
 */
@Injectable()
export class SupplierAccountsService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  /** Borcu ya da ödemesi olan tedarikçiler. */
  async accounts(supplierId?: string): Promise<{ supplierId: string; balances: SupplierBalance[] }[]> {
    return [...(await loadAccounts(this.ds, supplierId))].map(([id, x]) => ({ supplierId: id, balances: supplierBalances(x.debts, x.payments) }));
  }

  /** Bütün tedarikçilere toplam borç, para birimi başına. Fazla ödenen tedarikçi başkasının borcunu azaltmaz. */
  async totals(): Promise<{ currency: string; amount: number }[]> {
    const sum = new Map<string, number>();
    for (const { balances } of await this.accounts())
      for (const b of balances) if (b.balance > 0) sum.set(b.currency, roundMoney((sum.get(b.currency) ?? 0) + b.balance));
    return [...sum].map(([currency, amount]) => ({ currency, amount }));
  }

  /** `until` gününe kadar (dahil) vadesi gelen ve geçmiş ödenmemiş borçlar, eskiden yeniye. */
  async dues(until: string): Promise<{ supplier: string; currency: string; date: string; amount: number }[]> {
    const loaded = await loadAccounts(this.ds);
    if (!loaded.size) return [];
    const names = new Map((await this.ds.getRepository(Supplier).find({ where: { id: In([...loaded.keys()]) } })).map((s) => [s.id, s.name]));
    return [...loaded]
      .flatMap(([id, x]) =>
        [...new Set(x.debts.map((d) => d.currency))].flatMap((currency) =>
          openDues(
            x.debts.filter((d) => d.currency === currency),
            x.payments.filter((p) => p.currency === currency).reduce((s, p) => s + p.amount, 0),
          ).map((d) => ({ supplier: names.get(id) ?? '—', currency, ...d })),
        ),
      )
      .filter((d) => d.date <= until)
      .sort((a, b) => a.date.localeCompare(b.date) || a.supplier.localeCompare(b.supplier, 'tr'));
  }

  /** Borç ya da alacak dururken tedarikçi silinirse hesap ekrandan kaybolurdu. */
  async assertSettled(manager: EntityManager, supplierId: string): Promise<void> {
    const acc = (await loadAccounts(manager, supplierId)).get(supplierId);
    if (acc && supplierBalances(acc.debts, acc.payments).some((b) => b.balance !== 0)) {
      throw new ConflictException('Bu tedarikçinin kapanmamış hesabı var. Önce borcu ödeyin ya da yanlış kaydı düzeltin.');
    }
  }

  /** Ekstre: açılış borcu, bütün alımlar ve ödemeler; her satırda kalan borç, en yeni üstte. */
  async statement(supplierId: string) {
    await this.supplier(supplierId);
    const purchases: { id: string; at: Date; currency: string; amount: string; credit: boolean; due: string | null; note: string | null; created: Date }[] =
      await this.ds.query(
        `SELECT id, purchase_date AS at, currency, (total_amount - withholding_total) AS amount, on_credit AS credit,
                due_date::text AS due, note, created_at AS created
           FROM purchase_orders WHERE shop_id = $1 AND deleted_at IS NULL AND supplier_id = $2`,
        [ShopContext.requireShopId(), supplierId],
      );
    const manual = await this.ds.getRepository(SupplierPayment).find({ where: { supplierId } });
    const rows: StatementRow[] = [
      ...purchases.map((p) => ({
        id: p.id, kind: 'purchase' as const, day: trDay(p.at), currency: p.currency, amount: Number(p.amount),
        onCredit: p.credit, dueDate: p.credit ? p.due : null, note: p.note, createdAt: p.created,
      })),
      ...manual.map((m) => ({
        id: m.id, kind: m.kind, day: m.paidOn, currency: m.currency, amount: Number(m.amount), note: m.note ?? null, createdAt: m.createdAt,
      })),
    ];
    return withRunningBalance(rows);
  }

  async pay(supplierId: string, dto: CreateSupplierPaymentDto, userId: string): Promise<SupplierPayment> {
    return this.ds.transaction(async (manager) => {
      await requireSupplier(manager, supplierId);
      return this.add(manager, 'payment', supplierId, dto, userId);
    });
  }

  /** Programa geçmeden önceki borç. İki kez yazılırsa borç ikiye katlanırdı; tedarikçi satırı kilitlenerek bakılır. */
  async setOpening(supplierId: string, dto: CreateSupplierPaymentDto, userId: string): Promise<SupplierPayment> {
    return this.ds.transaction(async (manager) => {
      const supplier = await manager.findOne(Supplier, { where: { id: supplierId }, lock: { mode: 'pessimistic_write' } });
      if (!supplier) throw new NotFoundException('Tedarikçi bulunamadı.');
      const currency = dto.currency ?? 'TRY';
      if (await manager.findOne(SupplierPayment, { where: { supplierId, currency, kind: 'opening' } })) {
        throw new ConflictException('Açılış borcu zaten yazılmış. Değiştirmek için hesaptan silip yeniden yazın.');
      }
      return this.add(manager, 'opening', supplierId, dto, userId);
    });
  }

  private add(manager: EntityManager, kind: SupplierPayment['kind'], supplierId: string, dto: CreateSupplierPaymentDto, userId: string) {
    const today = trDay(ShopContext.now());
    const paidOn = dto.paidOn ?? today;
    if (paidOn > today) throw new BadRequestException('Tarih bugünden sonra olamaz.');
    return manager.save(
      manager.create(SupplierPayment, {
        supplierId,
        kind,
        amount: dto.amount,
        currency: dto.currency ?? 'TRY',
        paidOn,
        note: dto.note?.trim() || null,
        createdById: userId,
      }),
    );
  }

  async removePayment(supplierId: string, id: string): Promise<void> {
    await this.ds.transaction(async (manager) => {
      // Tedarikçi bu sırada siliniyorsa sıra beklenir; hesabı yeniden açılırsa listeye geri gelir (borç sahipsiz kalmasın).
      await manager.findOne(Supplier, { where: { id: supplierId }, withDeleted: true, lock: { mode: 'pessimistic_write' } });
      const row = await manager.findOne(SupplierPayment, { where: { id, supplierId } });
      if (!row) throw new NotFoundException('Kayıt bulunamadı.');
      await manager.softRemove(row);
      await reopenUnsettled(manager, [supplierId]);
    });
  }

  private async supplier(id: string): Promise<void> {
    if (!(await this.ds.getRepository(Supplier).findOne({ where: { id } }))) throw new NotFoundException('Tedarikçi bulunamadı.');
  }
}
