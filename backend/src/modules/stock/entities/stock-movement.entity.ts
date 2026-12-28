import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';
import { MaterialPlate } from '../../materials/entities/material-plate.entity';

/** Stok hareketinin türü (docs/STOK.md § Hareket defteri). */
export const MOVEMENT_TYPES = [
  'initial', // ilk giriş (kalem açılırken verilen miktar)
  'purchase', // alış (satın alma, tedarikçiden giriş)
  'sale', // satış
  'processing', // iş/işleme düşümü
  'transfer_in', // işletmeler arası alış (karşı işletmeden giriş)
  'transfer_out', // işletmeler arası çıkış
  'ownership', // konsinye sahiplik devri (sahipler arası)
  'adjustment', // elle/başka nedenle düzeltme
  'count', // sayım farkı (onaylanmış sayım)
  'return', // iade / iptalde geri ekleme
  'depletion', // "tamamını sat" / tükenme
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

/**
 * Stok hareket defteri: stok seviyesini (StockLevel) değiştiren HER işlem bir satır bırakır.
 * Yalnız eklenir (güncelleme/silme yoktur); bir (kalem, depo, sahip) üçlüsünün bakiyesi
 * hareketlerinin toplamına eşittir. `quantity` işaretlidir: giriş +, çıkış −.
 */
@Entity('stock_movements')
@Index(['plateId', 'createdAt'])
@Index(['refType', 'refId'])
@Index(['type'])
@Index(['shopId', 'createdAt', 'id']) // hareket listesi: dükkânın en yenileri
export class StockMovement extends ShopScopedEntity {
  @ManyToOne(() => MaterialPlate, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'plate_id' })
  plate: MaterialPlate;

  @Column({ name: 'plate_id' })
  plateId: string;

  @Column({ name: 'warehouse_id', type: 'uuid' })
  warehouseId: string;

  /** Konsinye sahibi (müşteri); boşsa işletmenin kendi stoğu. */
  @Column({ name: 'owner_customer_id', type: 'uuid', nullable: true })
  ownerCustomerId?: string | null;

  @Column({ type: 'varchar', length: 20 })
  type: MovementType;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  quantity: number;

  /** Hareketten sonra bu (kalem, depo, sahip) seviyesinin bakiyesi. */
  @Column({ name: 'balance_after', type: 'numeric', precision: 14, scale: 2 })
  balanceAfter: number;

  @Column({ type: 'varchar', length: 10, nullable: true })
  unit?: string | null;

  /** Kaynak belge türü (sale, purchase, processing_job, shop_transfer, stock_count ...) ve kimliği. */
  @Column({ name: 'ref_type', type: 'varchar', length: 30, nullable: true })
  refType?: string | null;

  @Column({ name: 'ref_id', type: 'uuid', nullable: true })
  refId?: string | null;

  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId?: string | null;

  @Column({ type: 'text', nullable: true })
  note?: string | null;
}
