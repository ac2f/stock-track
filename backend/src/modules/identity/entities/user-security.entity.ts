import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';

/**
 * Kullanıcının kimlik güvenliği durumu (kullanıcı başına en çok bir satır): e-posta doğrulaması ve iki adımlı
 * doğrulama (TOTP). `users` tablosundan ayrıdır: o tablo yerel sunuculara eşitlenir; gizli anahtarlar ve
 * kurtarma kodları merkezde kalır (bkz. NO_CAPTURE_TABLES, docs/GUVENLIK.md).
 */
@Entity('user_security')
export class UserSecurity extends BaseEntity {
  @Index({ unique: true })
  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  /** E-posta adresi doğrulandığı an (null: doğrulanmamış). */
  @Column({ name: 'email_verified_at', type: 'timestamptz', nullable: true })
  emailVerifiedAt?: Date | null;

  /** Doğrulanan adres (adres değişirse yeniden doğrulama gerekir). */
  @Column({ name: 'verified_email', type: 'varchar', length: 200, nullable: true })
  verifiedEmail?: string | null;

  /** TOTP gizli anahtarı (AES-256-GCM ile şifreli). Kurulum bitene kadar `pending_secret`te durur. */
  @Column({ name: 'totp_secret', type: 'text', nullable: true, select: false })
  totpSecret?: string | null;

  @Column({ name: 'totp_pending_secret', type: 'text', nullable: true, select: false })
  totpPendingSecret?: string | null;

  @Column({ name: 'totp_enabled_at', type: 'timestamptz', nullable: true })
  totpEnabledAt?: Date | null;

  /** En son kabul edilen TOTP adımı: aynı kod (aynı adım) ikinci kez kabul edilmez. */
  @Column({ name: 'totp_last_step', type: 'bigint', nullable: true, select: false })
  totpLastStep?: string | null;

  /** Kullanılmamış kurtarma kodlarının SHA-256 özetleri (kod kullanılınca listeden çıkar). */
  @Column({ name: 'recovery_hashes', type: 'jsonb', default: () => `'[]'`, select: false })
  recoveryHashes: string[];
}
