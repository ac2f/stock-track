import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';

/**
 * Oturum (cihaz) kaydı: her girişte bir satır. Yenileme (refresh) belgesi ve access token bu kaydın kimliğini
 * (`sid`) taşır; kayıt iptal edilince yenileme reddedilir, access token da (kısa önbellekle) hemen düşer.
 *
 * Eşitlenmez ve değişiklik günlüğüne girmez: her sunucu (merkez / yerel sunucu) kendi oturumlarını tutar;
 * cihaz limiti yalnız merkezde sayılır.
 */
@Entity('user_sessions')
@Index(['userId', 'revokedAt'])
export class UserSession extends BaseEntity {
  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  /** Arayüzde gösterilen cihaz adı ("Chrome · Windows"). */
  @Column({ name: 'device_label', type: 'varchar', length: 120, default: '' })
  deviceLabel: string;

  @Column({ name: 'user_agent', type: 'varchar', length: 300, default: '' })
  userAgent: string;

  @Column({ type: 'varchar', length: 64, default: '' })
  ip: string;

  /** Son belge verilişi (giriş / yenileme). Parola değişikliğinden önceyse oturum ölüdür. */
  @Column({ name: 'issued_at', type: 'timestamptz', default: () => 'now()' })
  issuedAt: Date;

  /** Yenileme belgesinin bitişi; geçince oturum sayılmaz. */
  @Index()
  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;

  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true })
  revokedAt?: Date | null;

  /** logout · self · admin · owner · limit · password */
  @Column({ name: 'revoked_reason', type: 'varchar', length: 20, nullable: true })
  revokedReason?: string | null;

  /** Oturumu kapatan kullanıcı (kendisi değilse). */
  @Column({ name: 'revoked_by', type: 'uuid', nullable: true })
  revokedBy?: string | null;
}
