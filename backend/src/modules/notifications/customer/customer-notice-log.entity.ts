import { Column, Entity, Index } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';

/**
 * Müşteri bildirimi gönderim günlüğü ve yeniden deneme kuyruğu. `idempotency_key` işletme içinde TEKİLDİR: aynı olay
 * ikinci kez kuyruğa girmez. Alıcının kendisi saklanmaz (yalnız maskeli gösterim): yeniden denemede müşteri kaydından
 * çözülür. Yalnız merkezde yazılır (NO_CAPTURE).
 */
@Entity('customer_notice_log')
@Index('uq_customer_notice_log_key', ['shopId', 'idempotencyKey'], { unique: true })
@Index(['shopId', 'createdAt'])
@Index(['status', 'nextAttemptAt'])
export class CustomerNoticeLog extends ShopScopedEntity {
  @Column({ type: 'varchar', length: 40 })
  type: string;

  @Column({ type: 'varchar', length: 12 })
  channel: string;

  @Column({ name: 'customer_id', type: 'uuid', nullable: true })
  customerId?: string | null;

  /** Maskeli alıcı (a***@alanadi.com, +9053•••••67). */
  @Column({ name: 'recipient_masked', type: 'varchar', length: 80, nullable: true })
  recipientMasked?: string | null;

  /** pending | retry | sent | failed | skipped */
  @Column({ type: 'varchar', length: 10, default: 'pending' })
  status: string;

  /** Atlama nedeni kodu (SKIP_REASONS) ya da hata metni. */
  @Column({ type: 'varchar', length: 300, nullable: true })
  error?: string | null;

  @Column({ type: 'int', default: 0 })
  attempts: number;

  @Column({ name: 'next_attempt_at', type: 'timestamptz', nullable: true })
  nextAttemptAt?: Date | null;

  @Column({ name: 'idempotency_key', type: 'varchar', length: 200 })
  idempotencyKey: string;

  @Column({ name: 'related_type', type: 'varchar', length: 30, nullable: true })
  relatedType?: string | null;

  @Column({ name: 'related_id', type: 'varchar', length: 64, nullable: true })
  relatedId?: string | null;

  /** Doldurulmuş ileti (konu + gövde): yeniden denemede aynı metin gider. Müşteri adı içerir; yalnız işletme görür. */
  @Column({ type: 'varchar', length: 300, nullable: true })
  subject?: string | null;

  @Column({ type: 'text', nullable: true })
  body?: string | null;

  /** Şablon değişkenleri (WhatsApp onaylı şablonu yeniden denemede aynı değerlerle doldurulur). */
  @Column({ type: 'jsonb', default: () => "'{}'" })
  vars: Record<string, string>;

  @Column({ name: 'sent_at', type: 'timestamptz', nullable: true })
  sentAt?: Date | null;

  /** Elle gönderilen "örnek" mi (günlükte ayrı gösterilir, olay tekrarına katılmaz). */
  @Column({ name: 'is_test', type: 'boolean', default: false })
  isTest: boolean;
}
