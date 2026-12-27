import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';
import { Supplier } from './supplier.entity';

/** Tedarikçiye yapılan ödeme. Borcu düşürür; gider sayılmaz (malın maliyeti satılınca kârdan zaten düşer). */
@Entity('supplier_payments')
@Index(['shopId', 'supplierId'])
export class SupplierPayment extends ShopScopedEntity {
  @ManyToOne(() => Supplier, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'supplier_id' })
  supplier?: Supplier;

  @Column({ name: 'supplier_id' })
  supplierId: string;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  amount: number;

  @Column({ length: 3, default: 'TRY' })
  currency: string;

  @Column({ name: 'paid_on', type: 'date' })
  paidOn: string;

  @Column({ type: 'varchar', length: 300, nullable: true })
  note?: string | null;

  /** Ödemeyi yazan kullanıcı. */
  @Column({ name: 'created_by_id', type: 'uuid', nullable: true })
  createdById?: string | null;
}
