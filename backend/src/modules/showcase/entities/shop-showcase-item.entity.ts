import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';

export type ShowcaseItemKind = 'profile' | 'card';

/**
 * Vitrinde öne çıkarılan öğe: profilin kendisi (`profile`) ya da başlık + görsel + kısa metinli duyuru/ürün kartı
 * (`card`). Şube başına hak sayısı `showcaseFeatured` limitidir (licensing/limits.ts); bitiş tarihi isteğe bağlıdır.
 * Sistem sahibi öğeyi kaldırabilir (soft-delete + not): hak serbest kalır.
 */
@Entity('shop_showcase_items')
export class ShopShowcaseItem extends BaseEntity {
  @Index()
  @Column({ name: 'shop_id', type: 'uuid' })
  shopId: string;

  @Column({ type: 'varchar', length: 10, default: 'profile' })
  kind: ShowcaseItemKind;

  @Column({ type: 'varchar', length: 80, nullable: true })
  title?: string | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  body?: string | null;

  @Column({ name: 'image_mime', type: 'varchar', length: 30, nullable: true })
  imageMime?: string | null;

  @Column({ type: 'bytea', nullable: true, select: false })
  image?: Buffer | null;

  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  /** Bitiş anı; boşsa süresiz. Geçince öğe öne çıkmaz ve hak serbest kalır. */
  @Column({ name: 'ends_at', type: 'timestamptz', nullable: true })
  endsAt?: Date | null;

  @Column({ name: 'created_by_id', type: 'uuid', nullable: true })
  createdById?: string | null;

  @Column({ name: 'removed_note', type: 'varchar', length: 300, nullable: true })
  removedNote?: string | null;
}
