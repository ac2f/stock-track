import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ReportReviewDto, ReviewDto } from './dto/showcase.dto';
import { ShowcaseFlagsService } from './showcase-flags.service';
import { PUBLIC_SHOP_SQL, VERIFIED_ACCOUNT_SQL, VERIFIED_SHOP_SQL, updateReturning } from './showcase.sql';
import { publicAuthorName, reviewDenial } from './showcase.util';

/** Yorumu yazan taraf: müşteri hesabı ya da bir işletmenin yöneticisi (işletme adına). */
export type ReviewActor =
  | { kind: 'account'; userId: string }
  | { kind: 'shop'; userId: string; shopId: string; isAdmin: boolean; isOwner: boolean };

interface Author {
  kind: 'account' | 'shop';
  userId: string;
  accountId: string | null;
  shopId: string | null;
  name: string;
  mayReview: boolean;
  userCreatedAt: Date;
}

interface Target {
  id: string;
  name: string;
  reviewsEnabled: boolean;
  rootId: string;
}

export interface MyReview {
  id: string;
  rating: number;
  body: string;
  verified: boolean;
  status: string;
  reply: { text: string; at: string } | null;
  createdAt: string;
  updatedAt: string;
}

const isUniqueViolation = (e: unknown): boolean => (e as { code?: string })?.code === '23505';

/**
 * Yorum ve puan yazma kuralları (docs/API.md › Vitrin). Yazar iki türlüdür (müşteri hesabı / işletme yöneticisi); kimlik her
 * zaman jetondan ve dükkân bağlamından gelir, istekteki gövdeden değil. Kurallar `reviewDenial` ile tek yerde.
 */
@Injectable()
export class ReviewsService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly flags: ShowcaseFlagsService,
  ) {}

  // ── Çözümleme ──────────────────────────────────────────────────────

  private async author(actor: ReviewActor): Promise<Author> {
    if (actor.kind === 'account') {
      const rows: { id: string; account_type: string; full_name: string; company_name: string | null; status: string; created_at: Date; is_active: boolean }[] =
        await this.ds.query(
          `SELECT a.id, a.account_type, a.full_name, a.company_name, a.status, u.created_at, u.is_active
             FROM customer_accounts a JOIN users u ON u.id = a.user_id
            WHERE a.user_id = $1 AND a.deleted_at IS NULL AND u.deleted_at IS NULL`,
          [actor.userId],
        );
      const a = rows[0];
      if (!a || a.status !== 'active' || !a.is_active) throw new ForbiddenException('Hesabınız etkin değil.');
      return {
        kind: 'account',
        userId: actor.userId,
        accountId: a.id,
        shopId: null,
        name: publicAuthorName({ accountType: a.account_type, fullName: a.full_name, companyName: a.company_name }),
        mayReview: true,
        userCreatedAt: new Date(a.created_at),
      };
    }
    if (actor.isOwner || !actor.isAdmin) {
      throw new ForbiddenException('Yorum işlemleri işletme adına yalnız işletme yöneticisi tarafından yapılır.');
    }
    const rows: { name: string; can_review: boolean | null; created_at: Date }[] = await this.ds.query(
      `SELECT s.name, p.can_review, u.created_at
         FROM shops s LEFT JOIN shop_profiles p ON p.shop_id = s.id AND p.deleted_at IS NULL, users u
        WHERE s.id = $1 AND s.deleted_at IS NULL AND u.id = $2`,
      [actor.shopId, actor.userId],
    );
    const r = rows[0];
    if (!r) throw new NotFoundException('İşletme bulunamadı.');
    return {
      kind: 'shop',
      userId: actor.userId,
      accountId: null,
      shopId: actor.shopId,
      name: r.name.slice(0, 160),
      mayReview: r.can_review !== false,
      userCreatedAt: new Date(r.created_at),
    };
  }

  /** Slug ile herkese açık (görünür) işletme; değilse 404 (var olup olmadığı sızmaz). */
  private async target(slug: string): Promise<Target> {
    const rows: { id: string; name: string; reviews_enabled: boolean; root_id: string }[] = await this.ds.query(
      `SELECT s.id, s.name, p.reviews_enabled, COALESCE(s.parent_shop_id, s.id) AS root_id
         FROM shops s JOIN shop_profiles p ON p.shop_id = s.id AND p.deleted_at IS NULL
        WHERE p.slug = $1 AND ${PUBLIC_SHOP_SQL}`,
      [String(slug).toLowerCase()],
    );
    const t = rows[0];
    if (!t) throw new NotFoundException('İşletme bulunamadı.');
    return { id: t.id, name: t.name, reviewsEnabled: t.reviews_enabled, rootId: t.root_id };
  }

  private async existing(author: Author, shopId: string): Promise<{ id: string } | null> {
    const rows: { id: string }[] = await this.ds.query(
      `SELECT id FROM shop_reviews WHERE shop_id = $1 AND deleted_at IS NULL
          AND (($2::uuid IS NOT NULL AND author_account_id = $2::uuid) OR ($3::uuid IS NOT NULL AND author_shop_id = $3::uuid))`,
      [shopId, author.accountId, author.shopId],
    );
    return rows[0] ?? null;
  }

  /** Yazarın buradaki son silinen yorumu gizlenmişse o durum: silip yeniden yazmak sistem sahibinin kararını aşmasın. */
  private async hiddenBefore(author: Author, shopId: string): Promise<{ hidden_note: string | null; hidden_at: Date | null } | null> {
    const rows: { status: string; hidden_note: string | null; hidden_at: Date | null }[] = await this.ds.query(
      `SELECT status, hidden_note, hidden_at FROM shop_reviews WHERE shop_id = $1 AND deleted_at IS NOT NULL
          AND (($2::uuid IS NOT NULL AND author_account_id = $2::uuid) OR ($3::uuid IS NOT NULL AND author_shop_id = $3::uuid))
        ORDER BY deleted_at DESC LIMIT 1`,
      [shopId, author.accountId, author.shopId],
    );
    return rows[0]?.status === 'hidden' ? rows[0] : null;
  }

  private async denial(author: Author, target: Target, isEdit: boolean): Promise<string | null> {
    const flags = await this.flags.get();
    let selfReview = false;
    if (author.shopId) {
      const [{ root }]: { root: string }[] = await this.ds.query(`SELECT COALESCE(parent_shop_id, id) AS root FROM shops WHERE id = $1`, [author.shopId]);
      selfReview = root === target.rootId;
    }
    const [{ n }]: { n: string }[] = await this.ds.query(
      // Silinmiş yorumlar da sayılır: sil-yeniden yaz döngüsüyle günlük sınır aşılamasın.
      `SELECT COUNT(*) AS n FROM shop_reviews WHERE author_user_id = $1 AND created_at > now() - interval '24 hours'`,
      [author.userId],
    );
    return reviewDenial({
      platformReviewsOn: flags.reviewsEnabled,
      targetAcceptsReviews: target.reviewsEnabled,
      authorMayReview: author.mayReview,
      selfReview,
      accountAgeMs: Date.now() - author.userCreatedAt.getTime(),
      reviewsLast24h: Number(n),
      isEdit,
    });
  }

  private async verified(author: Author, targetShopId: string): Promise<boolean> {
    const rows: unknown[] = author.accountId
      ? await this.ds.query(VERIFIED_ACCOUNT_SQL, [author.accountId, targetShopId])
      : await this.ds.query(VERIFIED_SHOP_SQL, [author.shopId, targetShopId]);
    return rows.length > 0;
  }

  private view(r: Record<string, unknown>): MyReview {
    return {
      id: String(r.id),
      rating: Number(r.rating),
      body: String(r.body),
      verified: !!r.verified,
      status: String(r.status),
      reply: r.reply_text ? { text: String(r.reply_text), at: new Date(r.reply_at as string).toISOString() } : null,
      createdAt: new Date(r.created_at as string).toISOString(),
      updatedAt: new Date(r.updated_at as string).toISOString(),
    };
  }

  // ── Uçlar ──────────────────────────────────────────────────────────

  /** Yazarın bu işletmedeki yorumu ve yorum yazıp yazamayacağı (arayüz formu ve uyarıyı buna göre çizer). */
  async mine(actor: ReviewActor, slug: string): Promise<{ review: MyReview | null; allowed: boolean; reason: string | null }> {
    const [author, target] = await Promise.all([this.author(actor), this.target(slug)]);
    const ex = await this.existing(author, target.id);
    const reason = await this.denial(author, target, !!ex);
    let review: MyReview | null = null;
    if (ex) {
      const rows: Record<string, unknown>[] = await this.ds.query(
        `SELECT id, rating, body, verified, status, reply_text, reply_at, created_at, updated_at FROM shop_reviews WHERE id = $1`,
        [ex.id],
      );
      review = this.view(rows[0]);
    }
    return { review, allowed: reason === null, reason };
  }

  /** Yorum yaz ya da (varsa) düzenle. Düzenlemede yanıt ve gizlenme durumu korunur. */
  async submit(actor: ReviewActor, slug: string, dto: ReviewDto): Promise<MyReview> {
    const [author, target] = await Promise.all([this.author(actor), this.target(slug)]);
    const ex = await this.existing(author, target.id);
    const reason = await this.denial(author, target, !!ex);
    if (reason) throw new ForbiddenException(reason);
    const verified = await this.verified(author, target.id);
    const hidden = ex ? null : await this.hiddenBefore(author, target.id);
    try {
      const rows: Record<string, unknown>[] = ex
        ? await updateReturning(this.ds,
            `UPDATE shop_reviews SET rating = $2, body = $3, verified = $4, updated_at = now() WHERE id = $1
             RETURNING id, rating, body, verified, status, reply_text, reply_at, created_at, updated_at`,
            [ex.id, dto.rating, dto.body, verified],
          )
        : await this.ds.query(
            `INSERT INTO shop_reviews (shop_id, author_kind, author_account_id, author_shop_id, author_user_id, author_name, rating, body, verified, status, hidden_note, hidden_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
             RETURNING id, rating, body, verified, status, reply_text, reply_at, created_at, updated_at`,
            [target.id, author.kind, author.accountId, author.shopId, author.userId, author.name, dto.rating, dto.body, verified,
              hidden ? 'hidden' : 'visible', hidden?.hidden_note ?? null, hidden?.hidden_at ?? null],
          );
      return this.view(rows[0]);
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException('Bu işletme için zaten bir yorumunuz var; düzenleyebilirsiniz.');
      throw e;
    }
  }

  /** Kendi yorumunu siler (yeniden yazabilir; gizlenmişse yenisi de gizli başlar). */
  async removeMine(actor: ReviewActor, slug: string): Promise<void> {
    const [author, target] = await Promise.all([this.author(actor), this.target(slug)]);
    const ex = await this.existing(author, target.id);
    if (!ex) throw new NotFoundException('Bu işletmede yorumunuz yok.');
    await this.ds.transaction(async (m) => {
      await m.query(`UPDATE shop_reviews SET deleted_at = now(), open_reports = 0 WHERE id = $1`, [ex.id]);
      await m.query(`UPDATE shop_review_reports SET status = 'resolved', resolved_at = now() WHERE review_id = $1 AND status = 'open'`, [ex.id]);
    });
  }

  /**
   * Yorumu şikâyet et → sistem sahibinin kuyruğuna. Giriş yapmış müşteri hesabı ya da işletme yöneticisi (yorum alan
   * işletmenin yöneticisi dahil) yapabilir; kendi yorumunu şikâyet edemez; bir kullanıcı bir yorumu bir kez bildirir.
   */
  async report(actor: ReviewActor, reviewId: string, dto: ReportReviewDto): Promise<{ ok: true }> {
    const author = await this.author(actor);
    await this.ds.transaction(async (m) => {
      const rows: { id: string; author_user_id: string }[] = await m.query(
        `SELECT id, author_user_id FROM shop_reviews WHERE id = $1 AND deleted_at IS NULL AND status = 'visible' FOR UPDATE`,
        [reviewId],
      );
      if (!rows[0]) throw new NotFoundException('Yorum bulunamadı.');
      if (rows[0].author_user_id === actor.userId) throw new BadRequestException('Kendi yorumunuzu bildiremezsiniz.');
      const ins: unknown[] = await m.query(
        `INSERT INTO shop_review_reports (review_id, reporter_user_id, reporter_shop_id, reason, note)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT (review_id, reporter_user_id) WHERE deleted_at IS NULL DO NOTHING RETURNING id`,
        [reviewId, actor.userId, author.shopId, dto.reason, dto.note ?? null],
      );
      if (!ins.length) throw new ConflictException('Bu yorumu zaten bildirdiniz.');
      await m.query(`UPDATE shop_reviews SET open_reports = open_reports + 1 WHERE id = $1`, [reviewId]);
    });
    return { ok: true };
  }
}
