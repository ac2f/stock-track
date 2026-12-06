import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Denetim kaydı (işlem geçmişi): kim, hangi işletmede, neyi, ne zaman, hangi
 * işlemle, nereden yaptı. YALNIZ EKLENİR: veritabanı tetikleyicisi
 * (audit-immutability.ts) güncellemeyi ve silmeyi reddeder; yalnız saklama
 * süresi dolanların temizliği ve KVKK anonimleştirmesindeki kişisel veri
 * karartması bilinçli bir oturum bayrağıyla yapılabilir.
 *
 * Dükkâna bağlı tablo DEĞİLDİR (ShopScopedEntity'den türemez): platform
 * işlemlerinde dükkân yoktur ve sistem sahibi tüm işletmelerinkini okur.
 * Okuyan uçlar `shop_id` koşulunu kendisi yazar.
 */
@Entity('audit_logs')
@Index('ix_audit_logs_shop_time', ['shopId', 'createdAt'])
@Index('ix_audit_logs_entity', ['entity', 'entityId'])
@Index('ix_audit_logs_user_time', ['userId', 'createdAt'])
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Kaydın yazıldığı an. */
  @Index()
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  /** İşlemin asıl zamanı (yerel sunucudan yeniden oynatılan işlemde yerelde yapıldığı an). */
  @Column({ name: 'occurred_at', type: 'timestamptz', default: () => 'now()' })
  occurredAt: Date;

  @Column({ name: 'shop_id', type: 'uuid', nullable: true })
  shopId: string | null;

  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId: string | null;

  /** Kullanıcının o anki adı (kullanıcı sonradan silinse de okunur). */
  @Column({ name: 'user_name', type: 'varchar', length: 120, nullable: true })
  userName: string | null;

  /** owner (sistem sahibi) | admin (işletme yöneticisi) | member | system | corel | portal | anonymous */
  @Column({ name: 'actor_role', type: 'varchar', length: 16, default: 'system' })
  actorRole: string;

  /** create | update | delete | login | approve | anonymize | export | support.access ... */
  @Column({ type: 'varchar', length: 60 })
  action: string;

  /** Tablo/varlık adı (customers, payments, shops ...). */
  @Column({ type: 'varchar', length: 80 })
  entity: string;

  @Column({ name: 'entity_id', type: 'varchar', length: 64, nullable: true })
  entityId: string | null;

  /** Kısa, insan okunur açıklama. */
  @Column({ type: 'varchar', length: 500, nullable: true })
  summary: string | null;

  /** Değişen alanların önce/sonra özeti ya da girdi özeti (hassas alanlar temizlenmiş). */
  @Column({ type: 'jsonb', nullable: true })
  changes: Record<string, unknown> | null;

  @Column({ type: 'varchar', length: 8, nullable: true })
  method: string | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  path: string | null;

  @Column({ type: 'smallint', nullable: true })
  status: number | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  ip: string | null;

  @Column({ name: 'user_agent', type: 'varchar', length: 300, nullable: true })
  userAgent: string | null;

  /** Yerel sunucudan (replika) aktarılan işlemde o sunucunun kimliği. */
  @Column({ name: 'replica_id', type: 'varchar', length: 64, nullable: true })
  replicaId: string | null;
}
