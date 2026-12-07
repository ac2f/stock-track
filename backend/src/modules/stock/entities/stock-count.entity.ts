import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';
import { MaterialPlate } from '../../materials/entities/material-plate.entity';

export type StockCountStatus = 'open' | 'approved' | 'cancelled';

/**
 * Stok sayım oturumu. Açılırken kapsamdaki stok seviyelerinin o anki miktarı satırlara yazılır
 * (beklenen); sayılan miktarlar girilir; yönetici onaylayınca YALNIZ o zaman fark hareketleri yazılır.
 * Onaysız/iptal sayım stoğu değiştirmez.
 */
@Entity('stock_counts')
@Index(['status'])
export class StockCount extends ShopScopedEntity {
  @Column({ type: 'varchar', length: 120 })
  title: string;

  @Column({ type: 'varchar', length: 12, default: 'open' })
  status: StockCountStatus;

  /** Kapsam: boşsa tüm depolar / tüm kategoriler. */
  @Column({ name: 'warehouse_id', type: 'uuid', nullable: true })
  warehouseId?: string | null;

  @Column({ name: 'category_id', type: 'uuid', nullable: true })
  categoryId?: string | null;

  @Column({ type: 'text', nullable: true })
  note?: string | null;

  @Column({ name: 'created_by_id', type: 'uuid', nullable: true })
  createdById?: string | null;

  @Column({ name: 'decided_by_id', type: 'uuid', nullable: true })
  decidedById?: string | null;

  @Column({ name: 'decided_at', type: 'timestamptz', nullable: true })
  decidedAt?: Date | null;

  @OneToMany(() => StockCountLine, (l) => l.count)
  lines?: StockCountLine[];
}

@Entity('stock_count_lines')
@Index(['countId'])
export class StockCountLine extends ShopScopedEntity {
  @ManyToOne(() => StockCount, (c) => c.lines, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'count_id' })
  count: StockCount;

  @Column({ name: 'count_id' })
  countId: string;

  @ManyToOne(() => MaterialPlate, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'plate_id' })
  plate: MaterialPlate;

  @Column({ name: 'plate_id' })
  plateId: string;

  @Column({ name: 'warehouse_id', type: 'uuid' })
  warehouseId: string;

  /** Oturum açılırken sistemdeki miktar. */
  @Column({ name: 'expected_qty', type: 'numeric', precision: 14, scale: 2, default: 0 })
  expectedQty: number;

  /** Sayılan miktar; girilmediyse NULL (o satır onayda atlanır). */
  @Column({ name: 'counted_qty', type: 'numeric', precision: 14, scale: 2, nullable: true })
  countedQty?: number | null;

  /** Onayda stoğa uygulanan fark (sayılan − beklenen). */
  @Column({ name: 'applied_delta', type: 'numeric', precision: 14, scale: 2, nullable: true })
  appliedDelta?: number | null;

  @Column({ name: 'counted_by_id', type: 'uuid', nullable: true })
  countedById?: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  note?: string | null;
}
