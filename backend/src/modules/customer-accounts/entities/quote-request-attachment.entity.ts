import { fileNameColumn } from '../../../common/files/upload-check.util';
import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';

/**
 * Teklif talebinin eki (fotoğraf/eskiz/PDF). İçerik veritabanında saklanır (talep başına en çok birkaç
 * küçük dosya); tür, içerikten (imza baytları) belirlenir — istemcinin söylediği türe güvenilmez.
 * Talebin dükkânı (`shop_id`) ve sahibi (`account_id`) ayrıca yazılır: indirme yetkisi buna bakar.
 */
@Entity('quote_request_attachments')
export class QuoteRequestAttachment extends BaseEntity {
  @Index()
  @Column({ name: 'request_id', type: 'uuid' })
  requestId: string;

  @Column({ name: 'shop_id', type: 'uuid' })
  shopId: string;

  @Column({ name: 'account_id', type: 'uuid' })
  accountId: string;

  @Column({ name: 'file_name', type: 'varchar', length: 160, transformer: fileNameColumn })
  fileName: string;

  @Column({ name: 'mime_type', type: 'varchar', length: 40 })
  mimeType: string;

  @Column({ name: 'size_bytes', type: 'int' })
  sizeBytes: number;

  @Column({ type: 'bytea', select: false })
  data: Buffer;
}
