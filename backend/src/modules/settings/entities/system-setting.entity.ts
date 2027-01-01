import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';

/**
 * Bütün sisteme ait (dükkândan bağımsız) tek satırlık ayarlar: tek bir
 * Telegram botu tüm dükkânlara hizmet eder, yedek tüm veritabanını kapsar.
 * Dükkâna özgü ayarlar (işletme kimliği, fiyatlar, bildirim sohbeti, Corel
 * anahtarı ...) AppSetting'dedir.
 */
@Entity('system_settings')
export class SystemSetting extends BaseEntity {
  /** Bot jetonu (@BotFather). Boşsa TELEGRAM_BOT_TOKEN kullanılır. */
  @Column({ name: 'telegram_bot_token', default: '' })
  telegramBotToken: string;

  /** Şifreli yedeğin gideceği sohbet. Boşsa ilk dükkânın bildirim sohbeti. */
  @Column({ name: 'backup_telegram_chat_id', default: '' })
  backupTelegramChatId: string;

  /**
   * Telegram üzerinden işlem yapabilecek kullanıcıların sayısal kimlikleri
   * (virgülle ayrılmış). Bu kişiler botta bütün dükkânlara erişir; liste
   * boşken hiç kimse yetkili değildir.
   */
  @Column({ name: 'telegram_allowed_user_ids', type: 'text', default: '' })
  telegramAllowedUserIds: string;

  /** Bu kurulumun kalıcı kimliği (eşitlemede: replika doğru merkeze mi bağlı?). */
  @Column({ name: 'instance_id', type: 'uuid', default: () => 'gen_random_uuid()' })
  instanceId: string;

  /** Değişiklik günlüğünün silindiği son sıra; daha gerisini isteyen replika baştan eşitlenir. */
  @Column({ name: 'sync_pruned_seq', type: 'bigint', default: 0 })
  syncPrunedSeq: string;

  // ── İşletme kaydı (kiralama) ─────────────────────────────────────────

  /** Herkese açık kayıt formu açık mı? Kapalıysa işletmeyi yalnız sistem sahibi açar. */
  @Column({ name: 'registration_open', default: true })
  registrationOpen: boolean;

  /** true → kayıt olan işletme onay beklemeden etkin olur. */
  @Column({ name: 'registration_auto_approve', default: false })
  registrationAutoApprove: boolean;

  /** Yeni kayıtta deneme süresi (gün). 0 → süresiz (yönetici sonradan belirler). */
  @Column({ name: 'trial_days', type: 'int', default: 14 })
  trialDays: number;

  // ── Kurulum lisansı ve beyaz etiket (docs/LISANSLAMA.md) ─────────────

  /** Platform ekranından girilen lisans anahtarı (boşsa LICENSE_KEY ortam değişkeni). */
  @Column({ name: 'license_key', type: 'text', default: '' })
  licenseKey: string;

  /** Arayüzde ve belgelerde görünen ürün adı (beyaz etiket). */
  @Column({ name: 'product_name', type: 'varchar', length: 60, default: 'StockTrack' })
  productName: string;

  /** Ürün logosu adresi (https:// ya da /yol); boşsa baş harf gösterilir. */
  @Column({ name: 'product_logo_url', type: 'varchar', length: 300, default: '' })
  productLogoUrl: string;

  @Column({ name: 'support_email', type: 'varchar', length: 160, default: '' })
  supportEmail: string;

  @Column({ name: 'support_phone', type: 'varchar', length: 40, default: '' })
  supportPhone: string;

  @Column({ name: 'support_url', type: 'varchar', length: 300, default: '' })
  supportUrl: string;

  /**
   * Sektör dışı müşteri hesabı kaydı (docs/MUSTERI-HESABI.md): 'open' → hemen etkin (varsayılan),
   * 'approval' → sistem sahibi onaylayana kadar bekler, 'closed' → form çalışmaz.
   */
  @Column({ name: 'customer_registration', type: 'varchar', length: 16, default: 'open' })
  customerRegistration: string;

  /**
   * Gelişmiş mali özellikler (KDV, belge numarası, kredi limiti, çek/senet, taksit, e-Fatura) için
   * platform düzeyi varsayılan. false (öntanımlı): işletmeye ayrıca açılmadıkça kapalı.
   * İşletmenin kendi `features.advancedFinance` değeri varsa o geçer.
   */
  @Column({ name: 'advanced_finance', default: false })
  advancedFinance: boolean;

  // ── Vitrin ve yorumlar (docs/API.md › Vitrin) ──────────────────────────────

  /** Vitrin ana anahtarı: kapalıyken herkese açık işletme sayfaları ve vitrin yanıt vermez. */
  @Column({ name: 'showcase_enabled', default: true })
  showcaseEnabled: boolean;

  /** Yorum ana anahtarı: kapalıyken yorum yazılamaz ve yorumlar/puanlar herkese açık sayfalarda gizlenir. */
  @Column({ name: 'reviews_enabled', default: true })
  reviewsEnabled: boolean;

  // ── Telefon bildirimi (Web Push) anahtarları: ilk kullanımda üretilir, gizli yarısı şifrelidir ──
  @Column({ name: 'vapid_public', type: 'varchar', length: 200, default: '' })
  vapidPublic: string;

  @Column({ name: 'vapid_private', type: 'varchar', length: 300, default: '' })
  vapidPrivate: string;

  /** Yedek şifre çözme anahtarlarının kopyası (PEM, art arda): yedek klasörü silinse de anahtar kaybolmaz. Hiçbir yanıtta dönmez. */
  @Column({ name: 'backup_keys', type: 'text', default: '', select: false })
  backupKeys: string;
}
