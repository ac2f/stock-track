import { Column, Entity, Index } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';
import {
  NotificationChannel,
  NotificationStatus,
  NotificationType,
} from '../enums/notification.enums';

/** Gönderilen bildirimlerin defteri (uygulama içi geçmiş + denetim). */
@Entity('notifications')
@Index(['type', 'createdAt'])
export class Notification extends ShopScopedEntity {
  @Column({ type: 'enum', enum: NotificationType })
  type: NotificationType;

  @Column({ type: 'enum', enum: NotificationChannel })
  channel: NotificationChannel;

  @Column({ type: 'enum', enum: NotificationStatus, default: NotificationStatus.PENDING })
  status: NotificationStatus;

  // Hedef (telegram chat id, e-posta vb.); log kanalında boş olabilir.
  @Column({ nullable: true })
  recipient?: string;

  @Column({ nullable: true })
  subject?: string;

  @Column({ type: 'text' })
  body: string;

  @Column({ type: 'text', nullable: true })
  error?: string;

  @Column({ name: 'sent_at', type: 'timestamptz', nullable: true })
  sentAt?: Date;

  // İlgili kayıt (ör. payment / sale / plate) izlenebilirlik için.
  @Column({ name: 'related_type', nullable: true })
  relatedType?: string;

  @Column({ name: 'related_id', nullable: true })
  relatedId?: string;

  /** 🔔 kutusunda görünen müşteri olayı (alert-events.ts); boşsa yalnız gönderim geçmişindedir. */
  @Column({ type: 'varchar', length: 30, nullable: true })
  event?: string | null;

  /** Bildirime dokununca açılan uygulama içi adres. */
  @Column({ type: 'varchar', length: 300, nullable: true })
  link?: string | null;
}
