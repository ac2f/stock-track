import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Kabul kaydı: hangi kullanıcı, hangi metnin hangi sürümünü, ne zaman, hangi
 * adresten kabul etti. İsteğe bağlı rıza geri alınınca `revokedAt` dolar
 * (kayıt silinmez: rızanın geçmişi kanıt olarak kalır).
 */
@Entity('legal_acceptances')
@Index('ix_legal_acceptances_user', ['userId', 'kind'])
export class LegalAcceptance {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Index()
  @Column({ name: 'document_id', type: 'uuid' })
  documentId: string;

  @Column({ type: 'varchar', length: 24 })
  kind: string;

  @Column({ type: 'int' })
  version: number;

  /** register | gate (yeni sürüm onayı) | settings (isteğe bağlı rıza) */
  @Column({ type: 'varchar', length: 16, default: 'gate' })
  source: string;

  @CreateDateColumn({ name: 'accepted_at', type: 'timestamptz' })
  acceptedAt: Date;

  @Column({ type: 'varchar', length: 64, nullable: true })
  ip: string | null;

  @Column({ name: 'user_agent', type: 'varchar', length: 300, nullable: true })
  userAgent: string | null;

  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true })
  revokedAt: Date | null;
}
