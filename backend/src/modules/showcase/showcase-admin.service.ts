import { utf8Name } from '../../common/files/upload-check.util';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { buildPaginatedResult } from '../../common/dto/paginated-result';
import { foldedWords, sqlFold } from '../../common/utils/search.util';
import { QueryAdminReviewsDto } from './dto/showcase.dto';
import { ACTIVE_ITEM_SQL, updateReturning } from './showcase.sql';
import { openFile } from '../../common/files/file-store';

/** Sistem sahibinin vitrin moderasyonu: yorum kuyruğu, öne çıkarılanlar ve profil yayından kaldırma. */
@Injectable()
export class ShowcaseAdminService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  async stats() {
    const [row]: { reports: string; hidden: string; profiles: string; featured: string }[] = await this.ds.query(
      `SELECT (SELECT COUNT(*) FROM shop_reviews WHERE deleted_at IS NULL AND status = 'visible' AND open_reports > 0) AS reports,
              (SELECT COUNT(*) FROM shop_reviews WHERE deleted_at IS NULL AND status = 'hidden') AS hidden,
              (SELECT COUNT(*) FROM shop_profiles WHERE deleted_at IS NULL AND is_public AND NOT moderation_hidden) AS profiles,
              (SELECT COUNT(*) FROM shop_showcase_items i WHERE ${ACTIVE_ITEM_SQL}) AS featured`,
    );
    return { openReports: Number(row.reports), hiddenReviews: Number(row.hidden), publicProfiles: Number(row.profiles), liveFeatured: Number(row.featured) };
  }

  // ── Yorumlar ───────────────────────────────────────────────────────

  async reviews(q: QueryAdminReviewsDto) {
    const status = q.status ?? 'reported';
    const cond =
      status === 'reported' ? `r.status = 'visible' AND r.open_reports > 0` : status === 'hidden' ? `r.status = 'hidden'` : `TRUE`;
    const [{ n }]: { n: string }[] = await this.ds.query(`SELECT COUNT(*) AS n FROM shop_reviews r WHERE r.deleted_at IS NULL AND ${cond}`);
    const rows: Record<string, unknown>[] = await this.ds.query(
      `SELECT r.id, r.author_kind, r.author_name, r.rating, r.body, r.verified, r.status, r.hidden_note, r.hidden_at, r.open_reports,
              r.reply_text, r.created_at, s.name AS shop_name, p.slug,
              COALESCE((SELECT json_agg(json_build_object('reason', x.reason, 'note', x.note, 'status', x.status, 'at', x.created_at) ORDER BY x.created_at DESC)
                          FROM shop_review_reports x WHERE x.review_id = r.id AND x.deleted_at IS NULL), '[]'::json) AS reports
         FROM shop_reviews r JOIN shops s ON s.id = r.shop_id LEFT JOIN shop_profiles p ON p.shop_id = s.id
        WHERE r.deleted_at IS NULL AND ${cond}
        ORDER BY r.open_reports DESC, r.created_at DESC LIMIT $1 OFFSET $2`,
      [q.limit, q.skip],
    );
    return buildPaginatedResult(
      rows.map((r) => ({
        id: String(r.id),
        shopName: String(r.shop_name),
        slug: (r.slug as string) ?? null,
        authorKind: r.author_kind,
        authorName: r.author_name,
        rating: Number(r.rating),
        body: r.body,
        verified: !!r.verified,
        status: r.status,
        hiddenNote: r.hidden_note ?? null,
        openReports: Number(r.open_reports),
        reply: r.reply_text ?? null,
        reports: r.reports,
        createdAt: new Date(r.created_at as string).toISOString(),
      })),
      Number(n),
      q.page,
      q.limit,
    );
  }

  /** Yorumu gizler (yayından kaldırır); açık şikâyetler "çözüldü" olur. */
  async hideReview(id: string, note: string | null, adminId: string) {
    return this.ds.transaction(async (m) => {
      const rows: unknown[] = await updateReturning(m,
        `UPDATE shop_reviews SET status = 'hidden', hidden_note = $2, hidden_at = now(), open_reports = 0
          WHERE id = $1 AND deleted_at IS NULL RETURNING id`,
        [id, note],
      );
      if (!rows.length) throw new NotFoundException('Yorum bulunamadı.');
      await m.query(`UPDATE shop_review_reports SET status = 'resolved', resolved_at = now(), resolved_by_id = $2 WHERE review_id = $1 AND status = 'open'`, [id, adminId]);
      return { ok: true };
    });
  }

  async unhideReview(id: string) {
    const rows: unknown[] = await updateReturning(this.ds,
      `UPDATE shop_reviews SET status = 'visible', hidden_note = NULL, hidden_at = NULL WHERE id = $1 AND deleted_at IS NULL RETURNING id`,
      [id],
    );
    if (!rows.length) throw new NotFoundException('Yorum bulunamadı.');
    return { ok: true };
  }

  /** Şikâyetleri yorumu gizlemeden kapatır (yorum uygun bulundu). */
  async dismissReports(id: string, adminId: string) {
    return this.ds.transaction(async (m) => {
      const rows: unknown[] = await updateReturning(m, `UPDATE shop_reviews SET open_reports = 0 WHERE id = $1 AND deleted_at IS NULL RETURNING id`, [id]);
      if (!rows.length) throw new NotFoundException('Yorum bulunamadı.');
      await m.query(`UPDATE shop_review_reports SET status = 'resolved', resolved_at = now(), resolved_by_id = $2 WHERE review_id = $1 AND status = 'open'`, [id, adminId]);
      return { ok: true };
    });
  }

  // ── Öne çıkarılanlar ───────────────────────────────────────────────

  async featured() {
    const rows: Record<string, unknown>[] = await this.ds.query(
      `SELECT i.id, i.kind, i.title, i.body, i.ends_at, i.created_at, s.name AS shop_name, p.slug,
              (${ACTIVE_ITEM_SQL}) AS live
         FROM shop_showcase_items i JOIN shops s ON s.id = i.shop_id LEFT JOIN shop_profiles p ON p.shop_id = s.id
        WHERE i.deleted_at IS NULL ORDER BY live DESC, i.created_at DESC LIMIT 200`,
    );
    return rows.map((r) => ({
      id: String(r.id),
      kind: r.kind,
      title: r.title ?? null,
      body: r.body ?? null,
      shopName: String(r.shop_name),
      slug: (r.slug as string) ?? null,
      live: !!r.live,
      endsAt: r.ends_at ? new Date(r.ends_at as string).toISOString() : null,
      createdAt: new Date(r.created_at as string).toISOString(),
    }));
  }

  /** Öğeyi kaldırır (soft-delete + not); işletmenin hakkı serbest kalır. */
  async removeFeatured(id: string, note: string | null) {
    const rows: unknown[] = await updateReturning(this.ds,
      `UPDATE shop_showcase_items SET deleted_at = now(), is_active = false, removed_note = $2 WHERE id = $1 AND deleted_at IS NULL RETURNING id`,
      [id, note],
    );
    if (!rows.length) throw new NotFoundException('Öğe bulunamadı.');
    return { ok: true };
  }

  // ── Profiller ──────────────────────────────────────────────────────

  async profiles(q: { page: number; limit: number; skip: number; search?: string }) {
    const params: unknown[] = [];
    const add = (v: unknown) => (params.push(v), `$${params.length}`);
    const where = [`p.deleted_at IS NULL`, `s.deleted_at IS NULL`, `(p.is_public OR p.moderation_hidden)`];
    for (const w of foldedWords(q.search)) {
      const t = add(`%${w}%`);
      where.push(`(${sqlFold('s.name')} LIKE ${t} ESCAPE '\\' OR ${sqlFold('p.slug')} LIKE ${t} ESCAPE '\\')`);
    }
    const cond = where.join(' AND ');
    const [{ n }]: { n: string }[] = await this.ds.query(`SELECT COUNT(*) AS n FROM shop_profiles p JOIN shops s ON s.id = p.shop_id WHERE ${cond}`, params);
    const rows: Record<string, unknown>[] = await this.ds.query(
      `SELECT s.id AS shop_id, s.name, s.province, s.district, p.slug, p.is_public, p.moderation_hidden, p.moderation_note,
              (SELECT COUNT(*) FROM shop_profile_photos ph WHERE ph.shop_id = s.id AND ph.deleted_at IS NULL) AS photos,
              (SELECT COUNT(*) FROM shop_reviews r WHERE r.shop_id = s.id AND r.deleted_at IS NULL) AS reviews
         FROM shop_profiles p JOIN shops s ON s.id = p.shop_id WHERE ${cond}
        ORDER BY ${sqlFold('s.name')} LIMIT ${add(q.limit)} OFFSET ${add(q.skip)}`,
      params,
    );
    return buildPaginatedResult(
      rows.map((r) => ({
        shopId: String(r.shop_id),
        name: String(r.name),
        province: (r.province as string) ?? null,
        district: (r.district as string) ?? null,
        slug: String(r.slug),
        isPublic: !!r.is_public,
        moderationHidden: !!r.moderation_hidden,
        moderationNote: (r.moderation_note as string) ?? null,
        photos: Number(r.photos),
        reviews: Number(r.reviews),
      })),
      Number(n),
      q.page,
      q.limit,
    );
  }

  /** Profili yayından kaldırır; işletme yeniden açamaz (öğe/fotoğraf da görünmez). */
  async hideProfile(shopId: string, note: string | null) {
    const rows: unknown[] = await updateReturning(this.ds,
      `UPDATE shop_profiles SET moderation_hidden = true, moderation_note = $2, moderated_at = now(), is_public = false, updated_at = now() WHERE shop_id = $1 RETURNING id`,
      [shopId, note],
    );
    if (!rows.length) throw new NotFoundException('Profil bulunamadı.');
    return { ok: true };
  }

  /** Engeli kaldırır; profil kapalı döner, işletme isterse yeniden açar. */
  async unhideProfile(shopId: string) {
    const rows: unknown[] = await updateReturning(this.ds,
      `UPDATE shop_profiles SET moderation_hidden = false, moderation_note = NULL, moderated_at = now(), updated_at = now() WHERE shop_id = $1 RETURNING id`,
      [shopId],
    );
    if (!rows.length) throw new NotFoundException('Profil bulunamadı.');
    return { ok: true };
  }

  /** Uygunsuz fotoğrafı kaldırır. */
  async removePhoto(photoId: string) {
    const rows: unknown[] = await updateReturning(this.ds, `UPDATE shop_profile_photos SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL RETURNING id`, [photoId]);
    if (!rows.length) throw new NotFoundException('Fotoğraf bulunamadı.');
    return { ok: true };
  }

  /** Bir işletmenin fotoğrafları (moderasyon önizlemesi). */
  async photosOf(shopId: string) {
    const rows: { id: string; file_name: string }[] = await this.ds.query(
      `SELECT id, file_name FROM shop_profile_photos WHERE shop_id = $1 AND deleted_at IS NULL ORDER BY sort_order, created_at`,
      [shopId],
    );
    return rows.map((r) => ({ id: r.id, fileName: utf8Name(r.file_name) }));
  }

  async photo(photoId: string): Promise<{ mime: string; data: Buffer }> {
    const rows: { mime_type: string; data: Buffer }[] = await this.ds.query(`SELECT mime_type, data FROM shop_profile_photos WHERE id = $1 AND deleted_at IS NULL`, [photoId]);
    if (!rows[0]) throw new NotFoundException('Fotoğraf bulunamadı.');
    return { mime: rows[0].mime_type, data: await openFile(rows[0].data) };
  }
}
