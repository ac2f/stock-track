import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';

/**
 * Profil fotoğrafı. Dosya içeriği (bytea) listelerde taşınmaz (`select: false`); yalnız görsel ucu okur. Tür içerikten
 * (imza baytları) belirlenir ve yalnız raster görüntü kabul edilir (upload-check.util). Merkezde kalır, eşitlenmez.
 */
@Entity('shop_profile_photos')
export class ShopProfilePhoto extends BaseEntity {
  @Index()
  @Column({ name: 'shop_id', type: 'uuid' })
  shopId: string;

  @Column({ name: 'mime_type', type: 'varchar', length: 30 })
  mimeType: string;

  @Column({ name: 'file_name', type: 'varchar', length: 120 })
  fileName: string;

  @Column({ type: 'int' })
  size: number;

  @Column({ type: 'bytea', select: false })
  data?: Buffer;

  @Column({ name: 'sort_order', type: 'int', default: 0 })
  sortOrder: number;
}
