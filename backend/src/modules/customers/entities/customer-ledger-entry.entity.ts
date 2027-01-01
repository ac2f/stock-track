import { LEDGER_CURRENCY } from '../../../common/money/currency';
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';
import { LedgerEntryType } from '../../../common/enums/ledger-entry-type.enum';
import { LedgerSourceType } from '../../../common/enums/ledger-source-type.enum';
import { Customer } from './customer.entity';

/**
 * Cari Defteri Hareketi.
 * Borcun nasıl biriktiğinin tam geçmişidir. Her hareket, o andaki kalan borcu
 * (balance_after) anlık görüntü olarak taşır → geçmişe dönük izlenebilirlik.
 */
@Entity('customer_ledger_entries')
@Index(['customerId', 'occurredAt'])
export class CustomerLedgerEntry extends ShopScopedEntity {
  @ManyToOne(() => Customer, (customer) => customer.ledgerEntries, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'customer_id' })
  customer: Customer;

  @Column({ name: 'customer_id' })
  customerId: string;

  @Column({ name: 'entry_type', type: 'enum', enum: LedgerEntryType })
  entryType: LedgerEntryType;

  @Column({ name: 'source_type', type: 'enum', enum: LedgerSourceType })
  sourceType: LedgerSourceType;

  /** Hareketi doğuran kaydın id'si (ör. payment.id, processing_job.id). */
  @Column({ name: 'source_id', nullable: true })
  sourceId?: string;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  amount: number;

  /** Hareketin birimi: dolarla verilen işin borcu dolar olarak durur, hiçbir zaman başka birime çevrilmez. */
  @Column({ length: 3, default: LEDGER_CURRENCY })
  currency: string;

  /** Bu hareketten sonra AYNI BİRİMDE kalan borç. */
  @Column({
    name: 'balance_after',
    type: 'numeric',
    precision: 14,
    scale: 2,
  })
  balanceAfter: number;

  @Column({ nullable: true })
  description?: string;

  /**
   * Açıklama sonradan (malzeme adı kullanılan ebatla) yeniden yazıldıysa ilk hali; bilgi kaybı olmasın
   * diye bir kez yazılır, değişmez. Boş: açıklama hiç değişmedi.
   */
  @Column({ name: 'original_description', type: 'text', nullable: true, select: false })
  originalDescription?: string | null;

  @Column({ name: 'occurred_at', type: 'timestamptz' })
  occurredAt: Date;
}
