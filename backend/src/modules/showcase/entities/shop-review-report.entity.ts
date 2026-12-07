import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../../common/entities/base.entity';

export type ReviewReportReason = 'abuse' | 'false' | 'spam' | 'other';
export const REVIEW_REPORT_REASONS: readonly ReviewReportReason[] = ['abuse', 'false', 'spam', 'other'];

/** Yoruma yapılan şikâyet; sistem sahibinin "Yorumlar" kuyruğunu besler. Bir kullanıcı bir yorumu bir kez şikâyet eder. */
@Entity('shop_review_reports')
@Index('uq_review_report', ['reviewId', 'reporterUserId'], { unique: true, where: '"deleted_at" IS NULL' })
export class ShopReviewReport extends BaseEntity {
  @Index()
  @Column({ name: 'review_id', type: 'uuid' })
  reviewId: string;

  @Column({ name: 'reporter_user_id', type: 'uuid' })
  reporterUserId: string;

  /** Şikâyetçi işletme adına mı yazdı (yorum yapılan işletmenin yöneticisi gibi)? */
  @Column({ name: 'reporter_shop_id', type: 'uuid', nullable: true })
  reporterShopId?: string | null;

  @Column({ type: 'varchar', length: 12 })
  reason: ReviewReportReason;

  @Column({ type: 'varchar', length: 300, nullable: true })
  note?: string | null;

  @Index()
  @Column({ type: 'varchar', length: 10, default: 'open' })
  status: 'open' | 'resolved';

  @Column({ name: 'resolved_at', type: 'timestamptz', nullable: true })
  resolvedAt?: Date | null;

  @Column({ name: 'resolved_by_id', type: 'uuid', nullable: true })
  resolvedById?: string | null;
}
