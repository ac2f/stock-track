import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { LedgerEntryType } from '../../../common/enums/ledger-entry-type.enum';
import { LedgerSourceType } from '../../../common/enums/ledger-source-type.enum';
import { roundMoney } from '../../../common/utils/area.util';
import { trDayIndex } from '../../../common/utils/tr-day.util';
import { Customer } from '../entities/customer.entity';
import { CustomerLedgerEntry } from '../entities/customer-ledger-entry.entity';
import { ShopContext } from '../../../common/shop/shop-context';

export interface LedgerMovement {
  customerId: string;
  amount: number;
  sourceType: LedgerSourceType;
  sourceId?: string;
  description?: string;
  occurredAt?: Date;
}

/** Aynı işlemde (aynı anda) yazılan hareketlerin sırası: açılış, borçlar, tahsilat, en son kapatma indirimi. */
const SAME_MOMENT: Partial<Record<LedgerSourceType, number>> = {
  [LedgerSourceType.OPENING]: 0,
  [LedgerSourceType.PAYMENT]: 2,
  [LedgerSourceType.DISCOUNT]: 3,
};

/**
 * Defter sırası: önce Türkiye günü, aynı günde kayıt anı. Elle girilen kayıtlar yalnız GÜN taşır
 * (03:00'e düşer), işler ise saat; yalnız saate bakmak, aynı gün işten sonra alınan tahsilatı işin
 * önüne koyar, borcun sıfırlandığı anı ve "son kapatmadan sonrası" ekstresini kaçırırdı.
 * Aynı işlemin satırlarında kayıt anı da eşittir; sıra türe göre verilmezse satır düzeltilince yer değiştiriyor,
 * kapatma indirimi tahsilatın önüne geçiyordu.
 */
export function sortLedger(entries: CustomerLedgerEntry[]): CustomerLedgerEntry[] {
  const time = (at?: Date | string) => (at ? new Date(at).getTime() : 0);
  return [...entries].sort(
    (a, b) =>
      trDayIndex(a.occurredAt) - trDayIndex(b.occurredAt) ||
      time(a.createdAt) - time(b.createdAt) ||
      (SAME_MOMENT[a.sourceType] ?? 1) - (SAME_MOMENT[b.sourceType] ?? 1),
  );
}

/**
 * Cari hesap DOMAIN servisi.
 *
 * Borç biriktirme ve azaltmanın TEK sahibi burasıdır. Her hareket:
 *  1) müşteri satırını kilitler (cluster'da yarış koşulunu önler),
 *  2) yeni bakiyeyi hesaplar,
 *  3) defter (ledger) hareketi yazar — balance_after ile,
 *  4) customers.current_balance'ı günceller.
 *
 * Tüm metotlar bir EntityManager (transaction) içinde çağrılacak şekilde
 * tasarlanmıştır → işleme/ödeme akışlarıyla atomik kalır.
 */
@Injectable()
export class CustomerAccountService {
  constructor(
    @InjectRepository(CustomerLedgerEntry)
    private readonly ledgerRepo: Repository<CustomerLedgerEntry>,
  ) {}

  /** Borç artışı (örn. işleme faturalandı). Yeni bakiyeyi döner. */
  applyDebit(manager: EntityManager, m: LedgerMovement): Promise<number> {
    return this.applyMovement(manager, LedgerEntryType.DEBIT, m);
  }

  /** Borç azalışı (örn. müşteri ödemesi). Yeni bakiyeyi döner. */
  applyCredit(manager: EntityManager, m: LedgerMovement): Promise<number> {
    return this.applyMovement(manager, LedgerEntryType.CREDIT, m);
  }

  /** Müşteri satırını kilitler ve güncel bakiyeyi döner: karar (ör. "borç var mı") kilit altında verilsin. */
  async lockBalance(manager: EntityManager, customerId: string): Promise<number> {
    if (!customerId) throw new NotFoundException('Müşteri bulunamadı.');
    const customer = await manager.findOne(Customer, {
      where: { id: customerId },
      lock: { mode: 'for_no_key_update' },
    });
    if (!customer) throw new NotFoundException('Müşteri bulunamadı.');
    return roundMoney(Number(customer.currentBalance));
  }

  private async applyMovement(
    manager: EntityManager,
    type: LedgerEntryType,
    m: LedgerMovement,
  ): Promise<number> {
    // Boş kimlikte TypeORM koşulu yok sayar: hareket ilk müşteriye yazılırdı.
    if (!m.customerId) throw new NotFoundException('Müşteri bulunamadı.');
    // Satırı kilitleyerek oku → eşzamanlı hareketlerde tutarlılık.
    const customer = await manager.findOne(Customer, {
      where: { id: m.customerId },
      lock: { mode: 'for_no_key_update' },
    });
    if (!customer) {
      throw new NotFoundException('Müşteri bulunamadı.');
    }

    const amount = roundMoney(m.amount);
    const signed = type === LedgerEntryType.DEBIT ? amount : -amount;
    const balanceAfter = roundMoney(Number(customer.currentBalance) + signed);

    customer.currentBalance = balanceAfter;
    await manager.save(customer);

    const entry = manager.create(CustomerLedgerEntry, {
      customerId: customer.id,
      entryType: type,
      sourceType: m.sourceType,
      sourceId: m.sourceId,
      amount,
      balanceAfter,
      description: m.description,
      occurredAt: m.occurredAt ?? ShopContext.now(),
    });
    await manager.save(entry);

    return balanceAfter;
  }

  /**
   * Defteri baştan toplayarak bakiyeyi yeniden hesaplar (doğrulama/onarım).
   * Cache'lenmiş current_balance ile çapraz kontrol için kullanılır.
   */
  async recalculate(
    manager: EntityManager,
    customerId: string,
  ): Promise<number> {
    const customer = await manager.findOne(Customer, {
      where: { id: customerId },
    });
    if (!customer) {
      throw new NotFoundException('Müşteri bulunamadı.');
    }

    const totals = await manager
      .getRepository(CustomerLedgerEntry)
      .createQueryBuilder('e')
      .select(
        `COALESCE(SUM(CASE WHEN e.entry_type = :debit THEN e.amount ELSE 0 END), 0)`,
        'debit',
      )
      .addSelect(
        `COALESCE(SUM(CASE WHEN e.entry_type = :credit THEN e.amount ELSE 0 END), 0)`,
        'credit',
      )
      .where('e.customer_id = :customerId', { customerId })
      .setParameters({
        debit: LedgerEntryType.DEBIT,
        credit: LedgerEntryType.CREDIT,
      })
      .getRawOne<{ debit: string; credit: string }>();

    const balance = roundMoney(
      Number(totals?.debit ?? 0) - Number(totals?.credit ?? 0),
    );
    customer.currentBalance = balance;
    await manager.save(customer);
    return balance;
  }

  /**
   * Defter satırlarına dokunmadan ÖNCE müşterileri kilitler (kimlik sırasıyla). Satır önce silinip müşteri sonra
   * kilitlenince, aynı müşterinin iki kaydını aynı anda silen işlemler birbirini bekliyor ve biri düşüyordu:
   * recomputeBalances öbür işlemin sildiği satırı da güncellemek ister.
   */
  private async lockCustomersOf(manager: EntityManager, sourceType: LedgerSourceType, sourceId: string): Promise<void> {
    const entries = await manager.getRepository(CustomerLedgerEntry).find({ where: { sourceType, sourceId }, select: { id: true, customerId: true } });
    for (const id of [...new Set(entries.map((e) => e.customerId))].sort()) {
      await manager.findOne(Customer, { where: { id }, withDeleted: true, lock: { mode: 'for_no_key_update' } });
    }
  }

  /**
   * Bir kaynağa (örn. işleme/satış) bağlı defter hareketlerini siler.
   * Silinen hareket sayısını döner. Çağıran, ardından recomputeBalances
   * çağırmalıdır.
   */
  async removeBySource(
    manager: EntityManager,
    sourceType: LedgerSourceType,
    sourceId: string,
  ): Promise<number> {
    await this.lockCustomersOf(manager, sourceType, sourceId);
    const result = await manager
      .getRepository(CustomerLedgerEntry)
      .delete({ sourceType, sourceId });
    return result.affected ?? 0;
  }

  /**
   * Bir kaynağa bağlı defter hareket(ler)ini günceller (tarih/açıklama/tutar).
   * Kuyruk işlemi düzenlendiğinde ekstrenin de yansıması için kullanılır.
   */
  async updateBySource(
    manager: EntityManager,
    sourceType: LedgerSourceType,
    sourceId: string,
    patch: { occurredAt?: Date; description?: string; amount?: number },
  ): Promise<void> {
    await this.lockCustomersOf(manager, sourceType, sourceId);
    const repo = manager.getRepository(CustomerLedgerEntry);
    const entries = await repo.find({ where: { sourceType, sourceId } });
    for (const entry of entries) {
      if (patch.occurredAt !== undefined) entry.occurredAt = patch.occurredAt;
      if (patch.description !== undefined) entry.description = patch.description;
      if (patch.amount !== undefined) entry.amount = roundMoney(patch.amount);
      await repo.save(entry);
    }
  }

  /**
   * Defteri kronolojik sırada yeniden yürüterek her hareketin balance_after
   * değerini ve müşterinin current_balance'ını yeniden hesaplar. Hareket
   * silindikten/güncellendikten sonra ekstrenin tutarlı kalması için.
   */
  async recomputeBalances(
    manager: EntityManager,
    customerId: string,
  ): Promise<number> {
    const customer = await manager.findOne(Customer, {
      where: { id: customerId },
      lock: { mode: 'for_no_key_update' },
    });
    if (!customer) {
      throw new NotFoundException('Müşteri bulunamadı.');
    }

    const repo = manager.getRepository(CustomerLedgerEntry);
    const entries = sortLedger(await repo.find({
      where: { customerId },
      order: { occurredAt: 'ASC', createdAt: 'ASC' },
    }));

    let running = 0;
    const changedIds: string[] = [];
    const changedBalances: number[] = [];
    for (const entry of entries) {
      const amount = roundMoney(Number(entry.amount));
      running = roundMoney(
        running +
          (entry.entryType === LedgerEntryType.DEBIT ? amount : -amount),
      );
      if (Number(entry.balanceAfter) !== running) {
        entry.balanceAfter = running;
        changedIds.push(entry.id);
        changedBalances.push(running);
      }
    }

    // Değişen satırlar tek UPDATE ile (satır satır kaydetmek yerine). Çağıranın
    // işlemi (manager) içinde çalışır; kimlikler dükkâna süzülmüş sorgudan gelir.
    if (changedIds.length) {
      await manager.query(
        `UPDATE customer_ledger_entries AS e
            SET balance_after = v.balance, updated_at = now()
           FROM UNNEST($1::uuid[], $2::numeric[]) AS v(id, balance)
          WHERE e.id = v.id`,
        [changedIds, changedBalances],
      );
    }

    customer.currentBalance = running;
    await manager.save(customer);
    return running;
  }

  /**
   * Müşterinin cari defter dökümü — KRONOLOJİK (eskiden yeniye) sırada ve
   * yürüyen bakiyesi baştan hesaplanmış olarak.
   *
   * `balance_after` sütunu, hareketin DEFTERE YAZILDIĞI andaki bakiyedir.
   * Geçmiş tarihli bir hareket (ör. 11.08 tarihli iş, 12.08 tarihli işten
   * sonra faturalanınca) araya girdiğinde bu anlık görüntü kronolojik sırayla
   * uyuşmaz; ekstre tarihe göre dizilince bakiye sütunu zıplar. Bu yüzden
   * ekstre için bakiye her zaman burada yeniden yürütülür → aşağı doğru
   * tutarlı birikir ve son satır güncel bakiyeye eşit çıkar.
   *
   * Yalnızca döndürülen nesneler üzerinde hesaplanır; veritabanına yazmaz
   * (kalıcı düzeltme {@link recomputeBalances} işidir).
   */
  async listLedger(customerId: string): Promise<CustomerLedgerEntry[]> {
    const entries = sortLedger(await this.ledgerRepo.find({
      where: { customerId },
      order: { occurredAt: 'ASC', createdAt: 'ASC' },
    }));

    let running = 0;
    for (const entry of entries) {
      const amount = roundMoney(Number(entry.amount));
      running = roundMoney(
        running +
          (entry.entryType === LedgerEntryType.DEBIT ? amount : -amount),
      );
      entry.balanceAfter = running;
    }
    return entries;
  }
}
