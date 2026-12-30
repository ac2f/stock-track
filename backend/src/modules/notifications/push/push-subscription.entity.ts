import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';

/**
 * Telefon/tarayıcı bildirimi aboneliği: bir cihaz, bir işletme. Oturuma bağlıdır: oturum kapanınca bu cihaza
 * bildirim gitmez. Yalnız merkezde tutulur.
 */
@Entity('push_subscriptions')
@Index(['endpoint', 'shopId'], { unique: true })
export class PushSubscriptionRow extends BaseEntity {
  @Index()
  @Column({ name: 'shop_id', type: 'uuid' })
  shopId: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({ name: 'session_id', type: 'uuid', nullable: true })
  sessionId?: string | null;

  @Column({ type: 'varchar', length: 600 })
  endpoint: string;

  @Column({ type: 'varchar', length: 200 })
  p256dh: string;

  @Column({ type: 'varchar', length: 100 })
  auth: string;

  /** Uygulamanın adresi (https): bildirim sunucusuna gönderen olarak bildirilir. */
  @Column({ type: 'varchar', length: 200, default: '' })
  origin: string;
}
