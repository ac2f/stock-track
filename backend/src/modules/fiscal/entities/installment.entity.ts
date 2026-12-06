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

  /** Tahsilatın kaydı (cari ödeme). */
  @Column({ name: 'payment_id', type: 'uuid', nullable: true })
  paymentId?: string | null;
}
