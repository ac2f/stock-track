import { fileNameColumn } from '../../../common/files/upload-check.util';
import { Column, Entity, Index } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';

export type ProofStatus = 'pending' | 'approved' | 'revision' | 'withdrawn';

/**
 * Müşterinin onayına sunulan tasarım/prova. Teklife (`quoteId`) ya da işe (`jobId`) bağlıdır; her
 * yeni sürüm (Prova 1, 2 ...) bir öncekinin bekleyen halini geri çeker. Müşteri onaylar ya da düzeltme
 * notu yazar; yanıtın zamanı, IP'si ve kanalı (panel/portal) kayıt altına alınır. Dosya içeriği
 * yerel sunucuya eşitlenmez (NO_CAPTURE).
 */
@Entity('field_proofs')
export class FieldProof extends ShopScopedEntity {
  @Index()
  @Column({ name: 'quote_id', type: 'uuid', nullable: true })
  quoteId?: string | null;

  @Index()
  @Column({ name: 'job_id', type: 'uuid', nullable: true })
  jobId?: string | null;

  /** Sıra numarası (parent başına 1'den). */
  @Column({ type: 'int' })
  version: number;

  @Column({ type: 'varchar', length: 120, nullable: true })
  title?: string | null;

  /** Müşteriye görünen açıklama (iç not değildir). */
  @Column({ type: 'varchar', length: 500, nullable: true })
  note?: string | null;

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: ProofStatus;

  @Column({ name: 'file_name', type: 'varchar', length: 160, transformer: fileNameColumn })
  fileName: string;

  @Column({ name: 'mime_type', type: 'varchar', length: 40 })
  mimeType: string;

  @Column({ name: 'size_bytes', type: 'int' })
  sizeBytes: number;

  @Column({ name: 'responded_at', type: 'timestamptz', nullable: true })
  respondedAt?: Date | null;

  @Column({ name: 'response_note', type: 'varchar', length: 1000, nullable: true })
  responseNote?: string | null;

  @Column({ name: 'response_ip', type: 'varchar', length: 64, nullable: true })
  responseIp?: string | null;

  /** 'panel' (müşteri hesabı) ya da 'portal' (bağlantı). */
  @Column({ name: 'responded_via', type: 'varchar', length: 10, nullable: true })
  respondedVia?: string | null;

  /** Yanıtlayan müşterinin adı (hesap adı/firma). */
  @Column({ name: 'responded_by', type: 'varchar', length: 160, nullable: true })
  respondedBy?: string | null;

  @Column({ name: 'created_by_id', type: 'uuid', nullable: true })
  createdById?: string | null;

  @Column({ type: 'bytea', select: false })
  data: Buffer;
}
