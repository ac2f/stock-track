import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';

/**
 * Gönderilmiş abonelik (kiralama) hatırlatmalarının kaydı: her eşik için TEK gönderim. `key` tekildir
 * (işletme:eşik:bitiş tarihi); süre uzatılınca bitiş tarihi değiştiği için yeni dönemin hatırlatmaları yeniden başlar.
 * Sistem sahibine günlük özet de `owner:digest:<gün>` anahtarıyla burada tutulur.
 */
@Entity('subscription_reminders')
@Index('uq_subscription_reminders_key', ['key'], { unique: true })
export class SubscriptionReminder extends BaseEntity {
  @Column({ type: 'varchar', length: 120 })
  key: string;

  @Column({ name: 'shop_id', type: 'uuid', nullable: true })
  shopId?: string | null;

  /** d14 | d7 | d1 | expired | digest */
  @Column({ type: 'varchar', length: 16 })
  kind: string;

  /** Hatırlatmanın ait olduğu bitiş tarihi (YYYY-AA-GG). */
  @Column({ name: 'subscription_until', type: 'varchar', length: 10, nullable: true })
  subscriptionUntil?: string | null;

  /** Kaç yöneticiye e-posta gitti (bilgi). */
  @Column({ name: 'mails_sent', type: 'int', default: 0 })
  mailsSent: number;
}
