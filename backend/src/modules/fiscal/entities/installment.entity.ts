import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';
import { Customer } from '../../customers/entities/customer.entity';

export type InstallmentPlanStatus = 'active' | 'completed' | 'cancelled';

/**
 * Taksitli tahsilat planı: müşterinin borcunun hangi tarihlerde, hangi tutarlarla ödeneceği.
 * Plan cariyi değiştirmez (borç satışla zaten yazılmıştır); taksit tahsil edilince gerçek bir tahsilat
 * (Payment) kaydedilir ve taksite bağlanır.
 */
@Entity('installment_plans')
@Index(['shopId', 'status'])
export class InstallmentPlan extends ShopScopedEntity {
  @ManyToOne(() => Customer, { eager: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'customer_id' })
  customer: Customer;

  @Column({ name: 'customer_id' })
  customerId: string;

  /** Planın ilgili olduğu satış (isteğe bağlı). */
  @Column({ name: 'sale_id', type: 'uuid', nullable: true })
  saleId?: string | null;

  @Column({ name: 'total_amount', type: 'numeric', precision: 14, scale: 2 })
  totalAmount: number;

  @Column({ type: 'varchar', length: 12, default: 'active' })
  status: InstallmentPlanStatus;

  @Column({ type: 'text', nullable: true })
  note?: string | null;

  @OneToMany(() => Installment, (i) => i.plan, { cascade: true, eager: true })
  installments: Installment[];
}

@Entity('installments')
@Index(['shopId', 'dueDate'])
export class Installment extends ShopScopedEntity {
  @ManyToOne(() => InstallmentPlan, (p) => p.installments, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'plan_id' })
  plan: InstallmentPlan;

  @Column({ name: 'plan_id' })
  planId: string;

  @Column({ type: 'int' })
  seq: number;

  @Column({ name: 'due_date', type: 'date' })
  dueDate: string;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  amount: number;

  @Column({
    name: 'paid_amount',
    type: 'numeric',
    precision: 14,
    scale: 2,
    default: 0,
  })
  paidAmount: number;

  @Column({ name: 'paid_at', type: 'timestamptz', nullable: true })
  paidAt?: Date | null;

  /** Son tahsilatın kaydı (cari ödeme); parça parça ödenmişse hepsi InstallmentPayment'ta. */
  @Column({ name: 'payment_id', type: 'uuid', nullable: true })
  paymentId?: string | null;
}

/** Taksidin tahsilatları: parça parça ödenen taksitte her tahsilat ayrı durur, biri silinince ötekiler etkilenmez. */
@Entity('installment_payments')
export class InstallmentPayment extends ShopScopedEntity {
  @ManyToOne(() => Installment, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'installment_id' })
  installment?: Installment;

  @Index()
  @Column({ name: 'installment_id' })
  installmentId: string;

  @Index()
  @Column({ name: 'payment_id', type: 'uuid' })
  paymentId: string;
}
