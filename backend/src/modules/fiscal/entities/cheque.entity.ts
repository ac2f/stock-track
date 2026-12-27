import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';
import { Customer } from '../../customers/entities/customer.entity';

export type ChequeKind = 'cheque' | 'note';
export type ChequeStatus = 'in_portfolio' | 'collected' | 'endorsed' | 'bounced';

export const CHEQUE_KINDS: readonly ChequeKind[] = ['cheque', 'note'];
export const CHEQUE_STATUSES: readonly ChequeStatus[] = ['in_portfolio', 'collected', 'endorsed', 'bounced'];

export const CHEQUE_STATUS_LABELS: Record<ChequeStatus, string> = {
  in_portfolio: 'Portföyde',
  collected: 'Tahsil edildi',
  endorsed: 'Ciro edildi',
  bounced: 'Karşılıksız',
};

/** Durum geçişleri: portföydeki evrak tahsil edilir, ciro edilir ya da karşılıksız çıkar; ciro edilen de tahsil/karşılıksız olabilir. */
export const CHEQUE_TRANSITIONS: Record<ChequeStatus, readonly ChequeStatus[]> = {
  in_portfolio: ['collected', 'endorsed', 'bounced'],
  endorsed: ['collected', 'bounced'],
  collected: [],
  bounced: [],
};

/**
 * Müşteriden alınan çek / senet (portföy). Tutar baz para birimindedir.
 * Alındığında müşterinin carisi alacaklanır (borç düşer); karşılıksız çıkarsa aynı tutar geri borçlanır.
 * Tahsil ve ciro cariyi değiştirmez (müşterinin borcu evrak alınırken kapanmıştır).
 */
@Entity('cheques')
@Index(['shopId', 'status', 'dueDate'])
export class Cheque extends ShopScopedEntity {
  @ManyToOne(() => Customer, { eager: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'customer_id' })
  customer: Customer;

  @Column({ name: 'customer_id' })
  customerId: string;

  @Column({ type: 'varchar', length: 10, default: 'cheque' })
  kind: ChequeKind;

  /** Çek/senet numarası. */
  @Column({ name: 'serial_no', type: 'varchar', length: 60 })
  serialNo: string;

  @Column({ name: 'bank_name', type: 'varchar', length: 120, nullable: true })
  bankName?: string | null;

  /** Keşideci (çeki/senedi düzenleyen). */
  @Column({ type: 'varchar', length: 160, nullable: true })
  drawer?: string | null;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  amount: number;

  @Column({ name: 'received_date', type: 'date' })
  receivedDate: string;

  @Column({ name: 'due_date', type: 'date' })
  dueDate: string;

  @Column({ type: 'varchar', length: 15, default: 'in_portfolio' })
  status: ChequeStatus;

  @Column({ name: 'status_date', type: 'date', nullable: true })
  statusDate?: string | null;

  /** Ciro edilen kişi/firma (status = endorsed). */
  @Column({ name: 'endorsed_to', type: 'varchar', length: 160, nullable: true })
  endorsedTo?: string | null;

  /** Tahsil edildiği banka hesabı (status = collected). */
  @Column({ name: 'bank_account_id', type: 'uuid', nullable: true })
  bankAccountId?: string | null;

  @Column({ type: 'text', nullable: true })
  note?: string | null;
}
