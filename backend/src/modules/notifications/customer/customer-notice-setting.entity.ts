import { Column, Entity, Index } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';

/**
 * Şube (dükkân) başına müşteri bildirimi ayarı: tür × kanal anahtarı. Satır yoksa KAPALI sayılır (öntanımlı hepsi kapalı).
 * Şablon boşsa türün varsayılan metni kullanılır. WhatsApp için Meta'nın onaylı şablon adı/dili ve değişken sırası.
 * Yalnız merkezde yönetilir ve gönderilir: yerel sunucuya eşitlenmez (NO_CAPTURE).
 */
@Entity('customer_notice_settings')
@Index('uq_customer_notice_settings', ['shopId', 'type', 'channel'], { unique: true, where: 'deleted_at IS NULL' })
export class CustomerNoticeSetting extends ShopScopedEntity {
  @Column({ type: 'varchar', length: 40 })
  type: string;

  /** email | whatsapp */
  @Column({ type: 'varchar', length: 12 })
  channel: string;

  @Column({ type: 'boolean', default: false })
  enabled: boolean;

  /** Özel şablon metni (boş: varsayılan). */
  @Column({ type: 'text', nullable: true })
  template?: string | null;

  /** Özel e-posta konusu (yalnız e-posta; boş: varsayılan). */
  @Column({ type: 'varchar', length: 200, nullable: true })
  subject?: string | null;

  /** WhatsApp: Meta'da onaylı şablonun adı (boş: şablonsuz → serbest metin yalnız 24 saat penceresinde). */
  @Column({ name: 'wa_template_name', type: 'varchar', length: 80, nullable: true })
  waTemplateName?: string | null;

  @Column({ name: 'wa_template_lang', type: 'varchar', length: 12, default: 'tr' })
  waTemplateLang: string;

  /** Şablonun {{1}}, {{2}} ... sırasıyla doldurulacak değişken adları. */
  @Column({ name: 'wa_template_params', type: 'jsonb', default: () => "'[]'" })
  waTemplateParams: string[];
}
