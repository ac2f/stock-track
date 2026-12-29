import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';
import { Customer } from '../../customers/entities/customer.entity';

/**
 * Tekrarlayan iş (aylık bakım, haftalık afiş değişimi …): günü gelince kuyruğa
 * malzemesiz bir hizmet işi olarak düşer; tamamlanınca faturalanır.
 */
@Entity('recurring_jobs')
@Index(['shopId', 'active', 'nextRunOn'])
export class RecurringJob extends ShopScopedEntity {
  @ManyToOne(() => Customer, { eager: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'customer_id' })
  customer?: Customer;

  @Column({ name: 'customer_id', type: 'uuid' })
  customerId: string;

  @Column({ length: 160 })
  title: string;

  @Column({ name: 'service_type_id', type: 'uuid', nullable: true })
  serviceTypeId?: string | null;

  @Column({ name: 'billing_unit', type: 'enum', enum: MeasurementType, default: MeasurementType.PIECE })
  billingUnit: MeasurementType;

  @Column({ type: 'numeric', precision: 12, scale: 3, default: 1, transformer: { to: (v: number) => v, from: (v: string) => Number(v) } })
  quantity: number;

  @Column({ name: 'unit_price', type: 'numeric', precision: 14, scale: 2, transformer: { to: (v: number) => v, from: (v: string) => Number(v) } })
  unitPrice: number;

  /** 'week' | 'month' */
  @Column({ length: 10, default: 'month' })
  period: 'week' | 'month';

  /** Her kaç dönemde bir (1 = her ay / her hafta). */
  @Column({ type: 'int', default: 1 })
  every: number;

  @Column({ name: 'next_run_on', type: 'date' })
  nextRunOn: string;

  /** Aylık işte ayın istenen günü (kişinin seçtiği tarihten). Boşsa (eski kayıt) sıradaki günün kendisi. */
  @Column({ name: 'month_day', type: 'int', nullable: true })
  monthDay?: number | null;

  @Column({ name: 'last_run_on', type: 'date', nullable: true })
  lastRunOn?: string | null;

  @Column({ default: true })
  active: boolean;

  @Column({ type: 'text', nullable: true })
  note?: string | null;

  /** İşleri "oluşturan" kullanıcı (kuyruktaki işin kaydedeni). */
  @Column({ name: 'created_by_id', type: 'uuid' })
  createdById: string;
}
