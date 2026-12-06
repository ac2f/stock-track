import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';

export type CustomerQuoteActionKind = 'accepted' | 'rejected' | 'revision';

/**
 * Müşteri hesabının bir teklife verdiği yanıt (onay, ret, revizyon isteği) — işletmenin "Gelen talepler"
 * ekranındaki yanıt akışı ve müşterinin geçmişi. Onay/ret teklifin durumunu da değiştirir; revizyon
 * isteği durumu değiştirmez (teklif "gönderildi" kalır, işletme düzenleyip yeniden gönderir).
 */
@Entity('customer_quote_actions')
@Index(['shopId', 'createdAt'])
export class CustomerQuoteAction extends BaseEntity {
  @Index()
  @Column({ name: 'quote_id', type: 'uuid' })
  quoteId: string;

  @Column({ name: 'shop_id', type: 'uuid' })
  shopId: string;

  @Column({ name: 'account_id', type: 'uuid' })
  accountId: string;

  @Column({ type: 'varchar', length: 16 })
  action: CustomerQuoteActionKind;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  note?: string | null;
}
