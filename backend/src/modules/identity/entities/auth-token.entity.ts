import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';

export type AuthTokenPurpose = 'password_reset' | 'email_verify' | 'two_factor_login';

/**
 * Tek kullanımlık, kısa ömürlü belirteçler (şifre sıfırlama, e-posta doğrulama, 2. adım ara belirteci).
 * Belirtecin KENDİSİ saklanmaz, yalnız SHA-256 özeti: veritabanı sızsa da bağlantılar kullanılamaz.
 * Merkezde kalır (eşitlenmez; bkz. NO_CAPTURE_TABLES).
 */
@Entity('auth_tokens')
@Index(['userId', 'purpose'])
export class AuthToken extends BaseEntity {
  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({ type: 'varchar', length: 24 })
  purpose: AuthTokenPurpose;

  @Index({ unique: true })
  @Column({ name: 'token_hash', type: 'varchar', length: 64 })
  tokenHash: string;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;

  /** Kullanıldığı an; doluysa belirteç ölüdür. */
  @Column({ name: 'used_at', type: 'timestamptz', nullable: true })
  usedAt?: Date | null;

  /** 2. adım ara belirteci: yanlış kod sayısı (üst sınırda belirteç ölür). */
  @Column({ type: 'int', default: 0 })
  attempts: number;

  /** 2. adım ara belirteci: kod kabul edildi (cihaz limiti nedeniyle yeniden denemede kod yeniden istenmez). */
  @Column({ name: 'verified_at', type: 'timestamptz', nullable: true })
  verifiedAt?: Date | null;

  /** Belirtecin verildiği adres (denetim/inceleme için). */
  @Column({ type: 'varchar', length: 64, default: '' })
  ip: string;
}
