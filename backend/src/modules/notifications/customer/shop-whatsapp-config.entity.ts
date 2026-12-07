import { Column, Entity, Index } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';

/**
 * İşletmenin kendi WhatsApp Business (Meta Cloud API) kimliği. Token AES-256-GCM ile şifreli saklanır ve API'de
 * ASLA geri döndürülmez (yalnız "tanımlı" bilgisi). Tanımlı değilse sistemin genel kimliği (ortam değişkeni) kullanılır.
 * Yalnız merkezde yönetilir; yerel sunucuya eşitlenmez (NO_CAPTURE).
 */
@Entity('shop_whatsapp_configs')
@Index('uq_shop_whatsapp_configs_shop', ['shopId'], { unique: true, where: 'deleted_at IS NULL' })
export class ShopWhatsappConfig extends ShopScopedEntity {
  @Column({ name: 'phone_number_id', type: 'varchar', length: 40 })
  phoneNumberId: string;

  /** seal() çıktısı (v1.iv.tag.veri). */
  @Column({ name: 'token_enc', type: 'text', select: false })
  tokenEnc: string;

  /** Bağlantıyı sınamak için son 4 hane (jetonun kendisi değil). */
  @Column({ name: 'token_hint', type: 'varchar', length: 8, nullable: true })
  tokenHint?: string | null;
}
