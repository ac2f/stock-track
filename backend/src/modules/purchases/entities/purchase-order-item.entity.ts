import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';
import { MaterialPlate } from '../../materials/entities/material-plate.entity';
import { PurchaseOrder } from './purchase-order.entity';

/** Satın alma kalemi — bir plakadan kaç adet, hangi birim fiyatla alındı. */
@Entity('purchase_order_items')
@Index(['purchaseOrderId'])
// Kalem maliyeti ve alış geçmişi plakaya göre aranır.
@Index(['plateId'])
export class PurchaseOrderItem extends ShopScopedEntity {
  @ManyToOne(() => PurchaseOrder, (order) => order.items, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'purchase_order_id' })
  purchaseOrder: PurchaseOrder;

  @Column({ name: 'purchase_order_id' })
  purchaseOrderId: string;

  @ManyToOne(() => MaterialPlate, { eager: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'plate_id' })
  plate: MaterialPlate;

  @Column({ name: 'plate_id' })
  plateId: string;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  quantity: number;

  @Column({ name: 'unit_price', type: 'numeric', precision: 14, scale: 2 })
  unitPrice: number;

  @Column({ name: 'line_total', type: 'numeric', precision: 14, scale: 2 })
  lineTotal: number;

  /**
   * Alınan parçanın ölçüsü (tabaka malzemede, isteğe bağlı). Verilirse alış
   * maliyeti (m²) standart tabaka yerine bu ölçüden hesaplanır — kesilmiş
   * parça alımında (ör. başka dükkândan) maliyet doğru çıksın.
   */
  @Column({ name: 'width_mm', type: 'numeric', precision: 10, scale: 2, nullable: true })
  widthMm?: number | null;

  @Column({ name: 'height_mm', type: 'numeric', precision: 10, scale: 2, nullable: true })
  heightMm?: number | null;

  // ── KDV (işletmede KDV açıksa dolar; kapalıyken boş/0 kalır) ──
  /** KDV oranı (yüzde). Boş: KDV uygulanmamış kalem. */
  @Column({ name: 'vat_rate', type: 'numeric', precision: 5, scale: 2, nullable: true })
  vatRate?: number | null;

  /** Tevkifat payı (n/10); 0 = yok. */
  @Column({ name: 'withholding_tenths', type: 'smallint', default: 0 })
  withholdingTenths: number;

  /** Matrah (KDV hariç, iskonto düşülmüş) ve KDV tutarı (kalem başına yuvarlanmış). */
  @Column({ name: 'net_amount', type: 'numeric', precision: 14, scale: 2, nullable: true })
  netAmount?: number | null;

  @Column({ name: 'vat_amount', type: 'numeric', precision: 14, scale: 2, nullable: true })
  vatAmount?: number | null;
}
