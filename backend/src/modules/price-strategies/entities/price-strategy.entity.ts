import { Column, Entity, Index } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';
import type { StrategyDefinition } from '../strategy-definition';

/** İşletmenin kendi fiyat hesaplama algoritması. Hesap: strategy-definition.ts; teklifteki kopyası QuoteItem.strategy. */
@Entity('price_strategies')
export class PriceStrategy extends ShopScopedEntity {
  /** Sistemin verdiği, bütün işletmelerde tek olan kimlik numarası (FS-XXXXXXXX). Değişmez. */
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 16 })
  code: string;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description?: string | null;

  @Column({ type: 'jsonb' })
  definition: StrategyDefinition;

  /** Her kaydedişte artar: teklifte hangi hâlin kullanıldığı ve iki kişinin aynı anda düzenlediği buradan anlaşılır. */
  @Column({ type: 'int', default: 1 })
  revision: number;

  /** Doluysa paylaşıma açık: kimlik numarasını bilen başka işletme kendi kopyasını oluşturabilir. */
  @Column({ name: 'shared_at', type: 'timestamptz', nullable: true })
  sharedAt?: Date | null;

  /** Başka işletmenin paylaştığından kopyalandıysa onun kimlik numarası. */
  @Column({ name: 'copied_from_code', type: 'varchar', length: 16, nullable: true })
  copiedFromCode?: string | null;
}
