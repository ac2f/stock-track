import { Column, Entity, Index } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';

/**
 * İşletmenin kendi kuru (1 `currency` = kaç TRY). Kayıt silinmez, yenisi eklenir: geçmiş işlem kendi günündeki kurla
 * çevrilmeye devam eder. `rate` boş satır "otomatik kura dön" demektir.
 */
@Entity('shop_exchange_rates')
@Index(['shopId', 'currency', 'asOf'])
export class ShopExchangeRate extends ShopScopedEntity {
  @Column({ length: 3 })
  currency: string;

  @Column({ type: 'numeric', precision: 18, scale: 6, nullable: true })
  rate: number | null;

  @Column({ name: 'as_of', type: 'timestamptz' })
  asOf: Date;
}
