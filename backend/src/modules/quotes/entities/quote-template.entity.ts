import { Column, Entity, Index } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';

/**
 * Hazır teklif şablonu / paket: "Kutu harf tabela 1 m" gibi sık verilen kalemler tek tıkla
 * yeni teklife dolar. Kalemler teklif formundaki girdiyle aynı biçimde (JSON) saklanır;
 * fiyatlar şablondaki gibidir, formda değiştirilebilir.
 */
@Entity('quote_templates')
@Index(['shopId', 'name'])
export class QuoteTemplate extends ShopScopedEntity {
  @Column({ length: 120 })
  name: string;

  @Column({ type: 'varchar', length: 300, nullable: true })
  description?: string | null;

  @Column({ type: 'text', nullable: true })
  note?: string | null;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  items: Record<string, unknown>[];

  @Column({ name: 'usage_count', type: 'int', default: 0 })
  usageCount: number;
}
