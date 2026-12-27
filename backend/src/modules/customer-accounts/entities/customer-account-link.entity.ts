import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';

/**
 * invited   → işletme davet kodu üretti; müşteri kodu girince 'active' olur (hesap henüz bilinmez).
 * requested → müşteri bağlanmak istedi; işletme bir müşteri kaydı seçip onaylarsa 'active'.
 * active    → işletme bu müşteri kaydının cari/sipariş bilgisini bu hesaba açtı.
 * declined  → işletme isteği reddetti.  revoked → taraflardan biri bağı kaldırdı / davet iptal.
 */
export type CustomerLinkStatus = 'invited' | 'requested' | 'active' | 'declined' | 'revoked';

/**
 * Müşteri hesabı ↔ işletmenin müşteri (cari) kaydı bağı. Cari/ekstre ve kayıt üzerinden açılan
 * siparişler YALNIZ 'active' bağla görünür; bağ hem işletmenin hem müşterinin onayıyla kurulur
 * (davet kodunu müşteri girer ya da müşterinin isteğini işletme onaylar).
 *
 * İki tarafa da aittir: dükkâna bağlı varlık DEĞİLDİR, sorgular `shop_id` / `account_id` koşulunu açıkça yazar.
 */
@Entity('customer_account_links')
@Index(['accountId', 'shopId'], { unique: true, where: `status = 'active' AND deleted_at IS NULL` })
@Index(['shopId', 'customerId'], { unique: true, where: `status = 'active' AND deleted_at IS NULL` })
@Index(['shopId', 'status'])
export class CustomerAccountLink extends BaseEntity {
  /** Davet henüz kullanılmadıysa boş. */
  @Index()
  @Column({ name: 'account_id', type: 'uuid', nullable: true })
  accountId?: string | null;

  @Column({ name: 'shop_id', type: 'uuid' })
  shopId: string;

  /** İşletmenin müşteri kaydı (müşteri isteğinde onaylanana kadar boş). */
  @Column({ name: 'customer_id', type: 'uuid', nullable: true })
  customerId?: string | null;

  @Column({ type: 'varchar', length: 16 })
  status: CustomerLinkStatus;

  @Column({ name: 'initiated_by', type: 'varchar', length: 10 })
  initiatedBy: 'shop' | 'customer';

  /** Davet kodunun SHA-256 özeti (kodun kendisi saklanmaz). */
  @Index()
  @Column({ name: 'invite_code_hash', type: 'varchar', length: 64, nullable: true })
  inviteCodeHash?: string | null;

  @Column({ name: 'invite_expires_at', type: 'timestamptz', nullable: true })
  inviteExpiresAt?: Date | null;

  /** Müşterinin işletmeye notu (bağlanma isteğinde). */
  @Column({ name: 'request_note', type: 'varchar', length: 300, nullable: true })
  requestNote?: string | null;

  @Column({ name: 'decided_at', type: 'timestamptz', nullable: true })
  decidedAt?: Date | null;

  /** Onaylayan/reddeden/davet eden işletme personeli. */
  @Column({ name: 'decided_by_id', type: 'uuid', nullable: true })
  decidedById?: string | null;

  /** İşletme bu müşteriye panelinde kendi malzemesini de gösteriyor mu? Kapalı gelir; işletme müşteri başına açar. */
  @Column({ name: 'show_materials', type: 'boolean', default: false })
  showMaterials: boolean;

  @Column({ name: 'revoked_by', type: 'varchar', length: 10, nullable: true })
  revokedBy?: 'shop' | 'customer' | null;
}
