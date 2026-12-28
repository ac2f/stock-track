import { fileNameColumn } from '../../../common/files/upload-check.util';
import { Column, Entity, Index } from 'typeorm';
import { ShopScopedEntity } from '../../../common/shop/shop-scoped.entity';

/**
 * Teklife ya da işe eklenen dosya (tasarım görseli, ölçü fotoğrafı, PDF). Tam olarak biri dolu:
 * `quoteId` ya da `jobId`. Tür içerikten (imza baytları) belirlenir (common/files/upload-check.util.ts).
 * İçerik veritabanındadır ve yerel sunucuya eşitlenmez (sync-tables NO_CAPTURE); uçlar yalnız merkezde çalışır.
 * `customerVisible`: işin eki müşteri panelinde/portalında görünsün mü (varsayılan gizli).
 */
@Entity('field_attachments')
export class FieldAttachment extends ShopScopedEntity {
  @Index()
  @Column({ name: 'quote_id', type: 'uuid', nullable: true })
  quoteId?: string | null;

  @Index()
  @Column({ name: 'job_id', type: 'uuid', nullable: true })
  jobId?: string | null;

  @Column({ name: 'file_name', type: 'varchar', length: 160, transformer: fileNameColumn })
  fileName: string;

  @Column({ name: 'mime_type', type: 'varchar', length: 40 })
  mimeType: string;

  @Column({ name: 'size_bytes', type: 'int' })
  sizeBytes: number;

  @Column({ name: 'customer_visible', type: 'boolean', default: false })
  customerVisible: boolean;

  @Column({ name: 'created_by_id', type: 'uuid', nullable: true })
  createdById?: string | null;

  @Column({ type: 'bytea', select: false })
  data: Buffer;
}
