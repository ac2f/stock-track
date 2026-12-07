import { BeforeInsert, BeforeUpdate, Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';
import { normalizePhone } from '../../../common/utils/phone.util';

export type CustomerAccountType = 'individual' | 'corporate';
export type CustomerAccountStatus = 'active' | 'pending' | 'suspended';

/**
 * Sektör dışı müşteri hesabı (bireysel ya da kurumsal son kullanıcı; docs/MUSTERI-HESABI.md).
 *
 * Bir `users` satırına (kind = 'customer') bağlıdır; giriş aynı e-posta/parola ile yapılır. Dükkânı yoktur:
 * hiçbir dükkâna bağlı değildir (ShopScopedEntity DEĞİL), işletmelerin verisini yalnız işletmenin rızasıyla
 * (talep → teklif, hesap bağlama) ve yalnız müşteriye açık alanlarla görür. Yerel sunuculara eşitlenmez.
 */
@Entity('customer_accounts')
export class CustomerAccount extends BaseEntity {
  @Index({ unique: true })
  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({ name: 'account_type', type: 'varchar', length: 16, default: 'individual' })
  accountType: CustomerAccountType;

  /** Ad soyad (kurumsalda yetkili kişi). */
  @Column({ name: 'full_name', type: 'varchar', length: 120 })
  fullName: string;

  /** Firma unvanı (kurumsal). */
  @Column({ name: 'company_name', type: 'varchar', length: 160, nullable: true })
  companyName?: string | null;

  /**
   * Vergi no (10 hane) ya da T.C. kimlik no (11 hane): isteğe bağlı, YALNIZ fatura için. İşletmeye yalnız
   * müşteri bir talepte "fatura bilgilerimi paylaş" derse o talebin kopyasıyla gider.
   */
  @Column({ name: 'tax_id', type: 'varchar', length: 11, nullable: true, select: false })
  taxId?: string | null;

  @Column({ name: 'tax_office', type: 'varchar', length: 80, nullable: true })
  taxOffice?: string | null;

  @Column({ type: 'varchar', length: 40 })
  phone: string;

  /** Karşılaştırılabilir telefon (905321234567); işletmenin müşteri kaydıyla eşleşme önerisi için. */
  @Index()
  @Column({ name: 'phone_normalized', type: 'varchar', length: 20, nullable: true })
  phoneNormalized?: string | null;

  /**
   * Telefon doğrulandığı an (SMS/arama ile doğrulama eklendiğinde dolar). Boşken işletme eşleştirme
   * isteğini onaylarken "telefon doğrulanmadı" uyarısı görür.
   */
  @Column({ name: 'phone_verified_at', type: 'timestamptz', nullable: true })
  phoneVerifiedAt?: Date | null;

  @Column({ type: 'varchar', length: 60 })
  province: string;

  @Column({ type: 'varchar', length: 80 })
  district: string;

  @Column({ name: 'address_line', type: 'varchar', length: 300, nullable: true })
  addressLine?: string | null;

  /** KVKK aydınlatma metninin okunduğu an ve metin sürümü. */
  @Column({ name: 'kvkk_notice_at', type: 'timestamptz' })
  kvkkNoticeAt: Date;

  /**
   * Eski kayıtlarda açık rıza anı. Artık istenmez (talebin işletmeye iletilmesi hizmetin gereğidir,
   * aydınlatma yeterli: kvkkNoticeAt); yeni kayıtlarda null.
   */
  @Column({ name: 'explicit_consent_at', type: 'timestamptz', nullable: true })
  explicitConsentAt: Date | null;

  @Column({ name: 'consent_version', type: 'varchar', length: 20 })
  consentVersion: string;

  @Index()
  @Column({ type: 'varchar', length: 16, default: 'active' })
  status: CustomerAccountStatus;

  /** İşletmelerden gelen iş durumu bildirimi tercihi (e-posta / WhatsApp); kapalıysa hiçbir işletme bu kanaldan göndermez. */
  @Column({ name: 'notify_email', type: 'boolean', default: true })
  notifyEmail: boolean;

  @Column({ name: 'notify_whatsapp', type: 'boolean', default: true })
  notifyWhatsapp: boolean;

  /** Sistem sahibinin notu (müşteriye gösterilmez). */
  @Column({ name: 'admin_note', type: 'text', nullable: true })
  adminNote?: string | null;

  @Column({ name: 'status_changed_at', type: 'timestamptz', nullable: true })
  statusChangedAt?: Date | null;

  @BeforeInsert()
  @BeforeUpdate()
  private syncPhone(): void {
    if (this.phone !== undefined) this.phoneNormalized = normalizePhone(this.phone);
  }
}
