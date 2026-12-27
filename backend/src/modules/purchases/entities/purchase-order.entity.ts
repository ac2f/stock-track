import { AfterLoad, Column, Entity, Index, JoinColumn, ManyToOne, OneToMany } from 'typeorm';
import { sortLines } from '../../../common/utils/line-order';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';
import { Supplier } from '../../suppliers/entities/supplier.entity';
import { Vehicle } from '../../vehicles/entities/vehicle.entity';
import { User } from '../../users/entities/user.entity';
import { Warehouse } from '../../warehouses/entities/warehouse.entity';
import { PurchaseOrderItem } from './purchase-order-item.entity';

/**
 * Satın Alma.
 * - Tedarikçi (kimden alındı)
 * - Satın almayı yapan personel
 * - Kullanılan araç
 * kayıt altına alınır. Kalemler stoğa giriş yapar.
 */
@Entity('purchase_orders')
// Tedarikçi hesap dökümü ve alış listesi (dükkân + tarih).
@Index(['supplierId'])
@Index(['shopId', 'purchaseDate'])
// Belge numarası işletme içinde benzersiz (boşlar çakışmaz: eski kayıtlar numarasız).
@Index(['shopId', 'docNo'], { unique: true })
export class PurchaseOrder extends ShopScopedEntity {
  @ManyToOne(() => Supplier, { eager: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'supplier_id' })
  supplier: Supplier;

  @Column({ name: 'supplier_id' })
  supplierId: string;

  @ManyToOne(() => User, { eager: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'purchased_by_id' })
  purchasedBy: User;

  @Column({ name: 'purchased_by_id' })
  purchasedById: string;

  @ManyToOne(() => Vehicle, { eager: true, nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'vehicle_id' })
  vehicle?: Vehicle;

  @Column({ name: 'vehicle_id', nullable: true })
  vehicleId?: string;

  // Malların gireceği depo.
  @ManyToOne(() => Warehouse, { eager: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'warehouse_id' })
  warehouse: Warehouse;

  @Column({ name: 'warehouse_id' })
  warehouseId: string;

  @Column({ name: 'purchase_date', type: 'timestamptz' })
  purchaseDate: Date;

  @Column({
    name: 'total_amount',
    type: 'numeric',
    precision: 14,
    scale: 2,
    default: 0,
  })
  totalAmount: number;

  @Column({ length: 3, default: 'TRY' })
  currency: string;

  @Column({ type: 'text', nullable: true })
  note?: string;

  @OneToMany(() => PurchaseOrderItem, (item) => item.purchaseOrder, {
    cascade: true,
    eager: true,
  })
  items: PurchaseOrderItem[];

  @AfterLoad()
  protected orderItems(): void {
    sortLines(this.items);
  }

  // ── KDV (docs/MALI.md) ──
  /** Fiyat biçimi: 'none' (KDV yok, eski davranış) | 'excluded' (KDV hariç) | 'included' (KDV dahil). */
  @Column({ name: 'vat_mode', type: 'varchar', length: 10, default: 'none' })
  vatMode: string;

  /** Matrah toplamı (yalnız vatMode != 'none' iken dolu). */
  @Column({ name: 'net_total', type: 'numeric', precision: 14, scale: 2, default: 0 })
  netTotal: number;

  @Column({ name: 'vat_total', type: 'numeric', precision: 14, scale: 2, default: 0 })
  vatTotal: number;

  /** Tevkifat toplamı; müşteriden alınacak = genel toplam − tevkifat. */
  @Column({ name: 'withholding_total', type: 'numeric', precision: 14, scale: 2, default: 0 })
  withholdingTotal: number;

  /** Belge numarası (SAT-2026-000123); eski kayıtlarda boş olabilir. */
  @Column({ name: 'doc_no', type: 'varchar', length: 30, nullable: true })
  docNo?: string | null;

  // ── Vade / ödeme koşulu ──
  /** Tutarı tedarikçinin hesabına borç yazıldı. Eski alımlar ve işletmeler arası alışlar borç sayılmaz. */
  @Column({ name: 'on_credit', type: 'boolean', default: false })
  onCredit: boolean;

  /** Ödeme koşulu (gün); 0 = peşin. */
  @Column({ name: 'payment_term_days', type: 'int', nullable: true })
  paymentTermDays?: number | null;

  /** Vade tarihi = belge tarihi + ödeme koşulu (boşsa vadesiz). */
  @Column({ name: 'due_date', type: 'date', nullable: true })
  dueDate?: string | null;
}
