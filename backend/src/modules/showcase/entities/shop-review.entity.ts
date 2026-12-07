import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';

export type ReviewAuthorKind = 'account' | 'shop';
export type ReviewStatus = 'visible' | 'hidden';

/**
 * İşletme yorumu ve puanı. Yazar ya bir müşteri hesabıdır (`authorAccountId`) ya da başka bir işletmenin yöneticisi
 * (`authorShopId`, işletme adına). Aynı yazar aynı işletmeye tek yorum yazar (düzenler); silinen yorum soft-delete olur
 * ve yazar yeniden yazabilir (kısmi benzersiz dizinler deleted_at'a bakar).
 *
 * Yayın öncesi onay YOK (kaldırma bildirimi usulü): yorum hemen yayımlanır, şikâyet edilirse sistem sahibi gizler.
 */
@Entity('shop_reviews')
@Index('uq_review_account', ['shopId', 'authorAccountId'], { unique: true, where: '"author_account_id" IS NOT NULL AND "deleted_at" IS NULL' })
@Index('uq_review_shop', ['shopId', 'authorShopId'], { unique: true, where: '"author_shop_id" IS NOT NULL AND "deleted_at" IS NULL' })
export class ShopReview extends BaseEntity {
  /** Yorum yapılan işletme (dükkân/şube). */
  @Index()
  @Column({ name: 'shop_id', type: 'uuid' })
  shopId: string;

  @Column({ name: 'author_kind', type: 'varchar', length: 10 })
  authorKind: ReviewAuthorKind;

  @Column({ name: 'author_account_id', type: 'uuid', nullable: true })
  authorAccountId?: string | null;

  @Column({ name: 'author_shop_id', type: 'uuid', nullable: true })
  authorShopId?: string | null;

  /** Yorumu yazan kullanıcı (günlük sınır ve hesap yaşı için). */
  @Index()
  @Column({ name: 'author_user_id', type: 'uuid' })
  authorUserId: string;

  /** Yayında görünen ad (yazma anındaki hâl): "Ahmet Y." ya da işletme adı. */
  @Column({ name: 'author_name', type: 'varchar', length: 160 })
  authorName: string;

  @Column({ type: 'smallint' })
  rating: number;

  @Column({ type: 'varchar', length: 1000 })
  body: string;

  /** "Doğrulanmış": yazar ile işletme arasında gerçek teklif/satış/iş kaydı var (yazılırken hesaplanır). */
  @Column({ default: false })
  verified: boolean;

  @Index()
  @Column({ type: 'varchar', length: 10, default: 'visible' })
  status: ReviewStatus;

  @Column({ name: 'hidden_note', type: 'varchar', length: 300, nullable: true })
  hiddenNote?: string | null;

  @Column({ name: 'hidden_at', type: 'timestamptz', nullable: true })
  hiddenAt?: Date | null;

  /** İşletmenin tek yanıtı. */
  @Column({ name: 'reply_text', type: 'varchar', length: 1000, nullable: true })
  replyText?: string | null;

  @Column({ name: 'reply_at', type: 'timestamptz', nullable: true })
  replyAt?: Date | null;

  @Column({ name: 'reply_by_id', type: 'uuid', nullable: true })
  replyById?: string | null;

  /** Açık şikâyet sayısı (kuyruk sıralaması için). */
  @Column({ name: 'open_reports', type: 'int', default: 0 })
  openReports: number;
}
