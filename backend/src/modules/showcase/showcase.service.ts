import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { utf8Name, checkAttachment } from '../../common/files/upload-check.util';
import { normalizePhone } from '../../common/utils/phone.util';
import { buildPaginatedResult, PaginatedResult } from '../../common/dto/paginated-result';
import { LimitsService } from '../licensing/limits.service';
import { FeaturedDto, PageDto, ReplyDto, UpdateShowcaseProfileDto } from './dto/showcase.dto';
import type { ContactShow, DayHours } from './entities/shop-profile.entity';
import { ShowcaseFlagsService } from './showcase-flags.service';
import { ACTIVE_ITEM_SQL, updateReturning } from './showcase.sql';
import {
  cleanHours,
  FEATURED_IMAGE_MAX_BYTES,
  hoursProblem,
  makeSlug,
  PHOTO_MAX_BYTES,
  PHOTO_MAX_COUNT,
  slugCandidate,
  slugProblem,
} from './showcase.util';
import { keepFile, openFile } from '../../common/files/file-store';

/** Postgres benzersizlik ihlali. */
const isUniqueViolation = (e: unknown): boolean => (e as { code?: string })?.code === '23505';

export interface ProfileRow {
  id: string;
  shop_id: string;
  slug: string;
  is_public: boolean;
  intro: string | null;
  hours: DayHours[] | null;
  whatsapp: string | null;
  contact_show: ContactShow | null;
  reviews_enabled: boolean;
  can_review: boolean;
  quote_requests_enabled: boolean;
  moderation_hidden: boolean;
  moderation_note: string | null;
}

export interface FeaturedView {
  id: string;
  kind: 'profile' | 'card';
  title: string | null;
  body: string | null;
  hasImage: boolean;
  isActive: boolean;
  /** Şu an vitrinde öne çıkıyor mu (etkin ve süresi dolmamış). */
  live: boolean;
  endsAt: string | null;
  createdAt: string;
}

/**
 * İşletmenin kendi vitrin yönetimi: profil, fotoğraflar, öne çıkarma ve gelen yorumların yanıtlanması. Her yöntem
 * çağıran denetleyicide "işletme yöneticisi" kontrolünden geçmiştir; burada yalnız `shopId` (istekteki dükkân) kullanılır,
 * kimlik istekten değil dükkân bağlamından gelir → başka dükkânın kaydı adreslenemez.
 */
@Injectable()
export class ShowcaseService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly limits: LimitsService,
    private readonly flags: ShowcaseFlagsService,
  ) {}

  // ── Profil ─────────────────────────────────────────────────────────

  /** Dükkânın profil satırı; yoksa dükkân adından kısa ad üreterek (kapalı, öntanımlı ayarlarla) oluşturur. */
  async ensureProfile(shopId: string): Promise<ProfileRow> {
    const existing = await this.findProfile(shopId);
    if (existing) return existing;
    const [shop]: { name: string }[] = await this.ds.query(`SELECT name FROM shops WHERE id = $1 AND deleted_at IS NULL`, [shopId]);
    if (!shop) throw new NotFoundException('İşletme bulunamadı.');
    const base = makeSlug(shop.name);
    for (let n = 1; n <= 200; n++) {
      const slug = slugCandidate(base, n);
      if (await this.slugTaken(slug)) continue;
      try {
        await this.ds.query(`INSERT INTO shop_profiles (shop_id, slug) VALUES ($1, $2) ON CONFLICT (shop_id) DO NOTHING`, [shopId, slug]);
      } catch (e) {
        if (isUniqueViolation(e)) continue; // kısa ad yarışta başkasına gitti: sıradakini dene
        throw e;
      }
      const row = await this.findProfile(shopId);
      if (row) return row;
    }
    throw new ConflictException('Kısa ad üretilemedi; lütfen elle bir kısa ad girin.');
  }

  private async findProfile(shopId: string): Promise<ProfileRow | null> {
    const rows: ProfileRow[] = await this.ds.query(`SELECT * FROM shop_profiles WHERE shop_id = $1 AND deleted_at IS NULL`, [shopId]);
    return rows[0] ?? null;
  }

  private async slugTaken(slug: string, exceptShopId?: string): Promise<boolean> {
    const rows: unknown[] = await this.ds.query(
      `SELECT 1 FROM shop_profiles WHERE slug = $1 AND ($2::uuid IS NULL OR shop_id <> $2::uuid) LIMIT 1`,
      [slug, exceptShopId ?? null],
    );
    return rows.length > 0;
  }

  /** "Profil ve vitrin" ekranının tüm verisi. */
  async view(shopId: string) {
    const p = await this.ensureProfile(shopId);
    const [shopRows, labels, photos, rating, featured, slots, flags, logo, requests] = await Promise.all([
      this.ds.query(`SELECT name, province, district, phone, website FROM shops WHERE id = $1`, [shopId]) as Promise<
        { name: string; province: string | null; district: string | null; phone: string | null; website: string | null }[]
      >,
      this.ds.query(
        `SELECT bl.id, bl.name FROM shop_labels sl JOIN business_labels bl ON bl.id = sl.label_id AND bl.deleted_at IS NULL AND bl.is_active
          WHERE sl.shop_id = $1 ORDER BY bl.sort_order, bl.name`,
        [shopId],
      ) as Promise<{ id: string; name: string }[]>,
      this.ds.query(
        `SELECT id, file_name, size FROM shop_profile_photos WHERE shop_id = $1 AND deleted_at IS NULL ORDER BY sort_order, created_at`,
        [shopId],
      ) as Promise<{ id: string; file_name: string; size: number }[]>,
      this.ds.query(
        `SELECT COUNT(*) AS n, COALESCE(AVG(rating), 0)::float8 AS avg FROM shop_reviews WHERE shop_id = $1 AND deleted_at IS NULL AND status = 'visible'`,
        [shopId],
      ) as Promise<{ n: string; avg: number }[]>,
      this.featuredList(shopId),
      this.limits.showcaseSlots(shopId),
      this.flags.get(),
      this.ds.query(`SELECT 1 FROM app_settings WHERE shop_id = $1 AND business_logo_at IS NOT NULL AND deleted_at IS NULL LIMIT 1`, [shopId]) as Promise<unknown[]>,
      this.ds.query(
        `SELECT COALESCE((s.features ->> 'customerRequests')::boolean, true) AS allowed,
                EXISTS (SELECT 1 FROM service_types t JOIN service_groups g ON g.id = t.group_id AND g.deleted_at IS NULL AND g.is_active
                         WHERE t.shop_id = s.id AND t.deleted_at IS NULL AND t.is_active AND t.show_on_showcase
                           AND EXISTS (SELECT 1 FROM service_tiers r WHERE r.type_id = t.id AND r.deleted_at IS NULL)) AS services
           FROM shops s WHERE s.id = $1`,
        [shopId],
      ) as Promise<{ allowed: boolean; services: boolean }[]>,
    ]);
    const s = shopRows[0];
    return {
      shopId,
      shopName: s?.name ?? '',
      slug: p.slug,
      path: `/i/${p.slug}`,
      isPublic: p.is_public,
      intro: p.intro,
      hours: p.hours,
      whatsapp: p.whatsapp,
      contactShow: { phone: !!p.contact_show?.phone, whatsapp: !!p.contact_show?.whatsapp, website: !!p.contact_show?.website },
      reviewsEnabled: p.reviews_enabled,
      canReview: p.can_review,
      quoteRequests: {
        enabled: p.quote_requests_enabled === true,
        // Düğmenin çıkması için: sistem sahibi özelliği kapatmamış ve en az bir hizmet vitrinde.
        allowed: requests[0]?.allowed !== false,
        hasServices: requests[0]?.services === true,
      },
      moderation: { hidden: p.moderation_hidden, note: p.moderation_note },
      // Profilin dışarıdan gelen alanları (işletme bilgileri ekranından düzenlenir).
      shop: { province: s?.province ?? null, district: s?.district ?? null, phone: s?.phone ?? null, website: s?.website ?? null },
      labels,
      hasLogo: logo.length > 0,
      photos: photos.map((x) => ({ id: x.id, fileName: utf8Name(x.file_name), size: x.size })),
      photoLimit: { max: PHOTO_MAX_COUNT, maxBytes: PHOTO_MAX_BYTES },
      rating: { average: Number(rating[0]?.avg ?? 0), count: Number(rating[0]?.n ?? 0) },
      featured,
      featuredSlots: slots,
      platform: flags,
    };
  }

  async updateProfile(shopId: string, dto: UpdateShowcaseProfileDto) {
    const p = await this.ensureProfile(shopId);
    const patch: Record<string, unknown> = {};

    if (dto.slug !== undefined && dto.slug !== p.slug) {
      const problem = slugProblem(dto.slug);
      if (problem) throw new BadRequestException(problem);
      if (await this.slugTaken(dto.slug, shopId)) throw new ConflictException('Bu kısa ad başka bir işletmede kullanılıyor.');
      patch.slug = dto.slug;
    }
    if (dto.isPublic !== undefined) {
      if (dto.isPublic && p.moderation_hidden) {
        throw new ForbiddenException(`Profiliniz sistem yöneticisi tarafından yayından kaldırıldı${p.moderation_note ? ` (${p.moderation_note})` : ''}; yeniden açılamaz.`);
      }
      patch.is_public = dto.isPublic;
    }
    if (dto.intro !== undefined) patch.intro = dto.intro;
    if (dto.hours !== undefined) {
      if (dto.hours === null) patch.hours = null;
      else {
        const problem = hoursProblem(dto.hours);
        if (problem) throw new BadRequestException(problem);
        patch.hours = JSON.stringify(cleanHours(dto.hours as DayHours[]));
      }
    }
    if (dto.whatsapp !== undefined) {
      if (dto.whatsapp !== null && !normalizePhone(dto.whatsapp)) throw new BadRequestException('WhatsApp numarası geçerli bir telefon olmalı.');
      patch.whatsapp = dto.whatsapp;
    }
    if (dto.contactShow !== undefined) {
      const c = dto.contactShow;
      patch.contact_show = JSON.stringify({ phone: c.phone === true, whatsapp: c.whatsapp === true, website: c.website === true });
    }
    if (dto.reviewsEnabled !== undefined) patch.reviews_enabled = dto.reviewsEnabled;
    if (dto.canReview !== undefined) patch.can_review = dto.canReview;
    if (dto.quoteRequestsEnabled !== undefined) patch.quote_requests_enabled = dto.quoteRequestsEnabled;

    const cols = Object.keys(patch);
    if (cols.length) {
      const sets = cols.map((c, i) => `${c} = $${i + 2}${c === 'hours' || c === 'contact_show' ? '::jsonb' : ''}`);
      try {
        await this.ds.query(`UPDATE shop_profiles SET ${sets.join(', ')}, updated_at = now() WHERE shop_id = $1`, [shopId, ...cols.map((c) => patch[c])]);
      } catch (e) {
        if (isUniqueViolation(e)) throw new ConflictException('Bu kısa ad başka bir işletmede kullanılıyor.');
        throw e;
      }
    }
    return this.view(shopId);
  }

  // ── Fotoğraflar ────────────────────────────────────────────────────

  async addPhoto(shopId: string, file: { buffer?: Buffer; originalname?: string; size?: number } | undefined) {
    await this.ensureProfile(shopId);
    const check = checkAttachment(file);
    if (!check.ok) throw new BadRequestException(check.reason);
    if (check.mime === 'application/pdf') throw new BadRequestException('Yalnız fotoğraf (JPG, PNG, WebP) yüklenebilir.');
    if (check.size > PHOTO_MAX_BYTES) throw new BadRequestException(`Fotoğraf en çok ${PHOTO_MAX_BYTES / 1024 / 1024} MB olabilir.`);
    const data = await keepFile(file!.buffer!);
    return this.ds.transaction(async (m) => {
      // Sayı denetimi dükkân profil satırı kilitliyken: aynı anda iki yükleme sınırı aşamaz.
      await m.query(`SELECT id FROM shop_profiles WHERE shop_id = $1 FOR UPDATE`, [shopId]);
      const [{ n, max }]: { n: string; max: number | null }[] = await m.query(
        `SELECT COUNT(*) AS n, MAX(sort_order) AS max FROM shop_profile_photos WHERE shop_id = $1 AND deleted_at IS NULL`,
        [shopId],
      );
      if (Number(n) >= PHOTO_MAX_COUNT) throw new ConflictException(`En çok ${PHOTO_MAX_COUNT} fotoğraf yüklenebilir; önce birini silin.`);
      const rows: { id: string }[] = await m.query(
        `INSERT INTO shop_profile_photos (shop_id, mime_type, file_name, size, data, sort_order) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [shopId, check.mime, check.fileName, check.size, data, (max ?? 0) + 1],
      );
      return { id: rows[0].id, fileName: check.fileName, size: check.size };
    });
  }

  async removePhoto(shopId: string, photoId: string): Promise<void> {
    const rows: unknown[] = await updateReturning(this.ds,
      `UPDATE shop_profile_photos SET deleted_at = now() WHERE id = $1 AND shop_id = $2 AND deleted_at IS NULL RETURNING id`,
      [photoId, shopId],
    );
    if (!rows.length) throw new NotFoundException('Fotoğraf bulunamadı.');
  }

  /** İşletmenin kendi önizlemesi için fotoğraf (yayında olmasa da). */
  async photoOf(shopId: string, photoId: string): Promise<{ mime: string; data: Buffer }> {
    const rows: { mime_type: string; data: Buffer }[] = await this.ds.query(
      `SELECT mime_type, data FROM shop_profile_photos WHERE id = $1 AND shop_id = $2 AND deleted_at IS NULL`,
      [photoId, shopId],
    );
    if (!rows[0]) throw new NotFoundException('Fotoğraf bulunamadı.');
    return { mime: rows[0].mime_type, data: await openFile(rows[0].data) };
  }

  // ── Öne çıkarma ────────────────────────────────────────────────────

  async featuredList(shopId: string): Promise<FeaturedView[]> {
    const rows: Record<string, unknown>[] = await this.ds.query(
      `SELECT i.id, i.kind, i.title, i.body, i.image_mime, i.is_active, i.ends_at, i.created_at,
              (${ACTIVE_ITEM_SQL}) AS live
         FROM shop_showcase_items i WHERE i.shop_id = $1 AND i.deleted_at IS NULL ORDER BY i.created_at DESC`,
      [shopId],
    );
    return rows.map((r) => ({
      id: String(r.id),
      kind: r.kind as 'profile' | 'card',
      title: (r.title as string) ?? null,
      body: (r.body as string) ?? null,
      hasImage: !!r.image_mime,
      isActive: !!r.is_active,
      live: !!r.live,
      endsAt: r.ends_at ? new Date(r.ends_at as string).toISOString() : null,
      createdAt: new Date(r.created_at as string).toISOString(),
    }));
  }

  private parseEndsAt(v: string | null | undefined): Date | null | undefined {
    if (v === undefined) return undefined;
    if (v === null) return null;
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) throw new BadRequestException('Bitiş tarihi geçersiz.');
    const now = Date.now();
    if (d.getTime() <= now) throw new BadRequestException('Bitiş tarihi gelecekte olmalı.');
    if (d.getTime() > now + 366 * 24 * 3600 * 1000) throw new BadRequestException('Bitiş tarihi en çok bir yıl sonrası olabilir.');
    return d;
  }

  private assertCardFields(kind: 'profile' | 'card', title: string | null | undefined): void {
    if (kind === 'card' && (!title || title.trim().length < 3)) throw new BadRequestException('Kart için en az 3 karakterlik bir başlık gerekli.');
  }

  async createFeatured(shopId: string, userId: string, dto: FeaturedDto): Promise<FeaturedView> {
    await this.ensureProfile(shopId);
    this.assertCardFields(dto.kind, dto.title);
    const endsAt = this.parseEndsAt(dto.endsAt) ?? null;
    const id = await this.ds.transaction(async (m: EntityManager) => {
      // Hak denetimi ana dükkân kilitliyken ve eklemeyle aynı işlemde: iki eşzamanlı istek son hakkı alamaz.
      await this.limits.assertShowcaseSlot(m, shopId);
      const rows: { id: string }[] = await m.query(
        `INSERT INTO shop_showcase_items (shop_id, kind, title, body, ends_at, created_by_id) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [shopId, dto.kind, dto.kind === 'card' ? dto.title : null, dto.kind === 'card' ? (dto.body ?? null) : null, endsAt, userId],
      );
      return rows[0].id;
    });
    return (await this.featuredList(shopId)).find((x) => x.id === id)!;
  }

  async updateFeatured(shopId: string, itemId: string, dto: Partial<FeaturedDto> & { isActive?: boolean }): Promise<FeaturedView> {
    await this.ds.transaction(async (m) => {
      const rows: { kind: 'profile' | 'card'; title: string | null; is_active: boolean; live: boolean; expired: boolean }[] = await m.query(
        `SELECT i.kind, i.title, i.is_active, (${ACTIVE_ITEM_SQL}) AS live,
                COALESCE(i.ends_at <= now(), false) AS expired FROM shop_showcase_items i
          WHERE i.id = $1 AND i.shop_id = $2 AND i.deleted_at IS NULL FOR UPDATE`,
        [itemId, shopId],
      );
      const cur = rows[0];
      if (!cur) throw new NotFoundException('Öğe bulunamadı.');
      const kind = dto.kind ?? cur.kind;
      const title = dto.title !== undefined ? dto.title : cur.title;
      this.assertCardFields(kind, title);
      const endsAt = this.parseEndsAt(dto.endsAt);
      if (dto.isActive === true && cur.expired && endsAt === undefined) {
        throw new BadRequestException('Bu öne çıkarmanın süresi dolmuş; kaldırıp yeni bitiş tarihiyle yeniden ekleyin.');
      }
      const willBeActive = dto.isActive ?? cur.is_active;
      // Yeniden etkinleştirme ya da süresi dolmuşu uzatma yeni bir hak harcar: limiti denetle.
      if (willBeActive && (!cur.live || (dto.isActive === true && !cur.is_active))) {
        await this.limits.assertShowcaseSlot(m, shopId, itemId);
      }
      await m.query(
        `UPDATE shop_showcase_items SET kind = $3, title = $4, body = CASE WHEN $9::boolean THEN $5 ELSE body END, is_active = $6,
                ends_at = CASE WHEN $7::boolean THEN $8::timestamptz ELSE ends_at END, updated_at = now()
          WHERE id = $1 AND shop_id = $2`,
        [itemId, shopId, kind, kind === 'card' ? title : null, dto.body ?? null, willBeActive, endsAt !== undefined, endsAt ?? null, dto.body !== undefined],
      );
      if (kind === 'profile') await m.query(`UPDATE shop_showcase_items SET body = NULL, image = NULL, image_mime = NULL WHERE id = $1`, [itemId]);
    });
    return (await this.featuredList(shopId)).find((x) => x.id === itemId)!;
  }

  async removeFeatured(shopId: string, itemId: string): Promise<void> {
    const rows: unknown[] = await updateReturning(this.ds,
      `UPDATE shop_showcase_items SET deleted_at = now(), is_active = false WHERE id = $1 AND shop_id = $2 AND deleted_at IS NULL RETURNING id`,
      [itemId, shopId],
    );
    if (!rows.length) throw new NotFoundException('Öğe bulunamadı.');
  }

  async setFeaturedImage(shopId: string, itemId: string, file: { buffer?: Buffer; originalname?: string; size?: number } | undefined): Promise<void> {
    const check = checkAttachment(file);
    if (!check.ok) throw new BadRequestException(check.reason);
    if (check.mime === 'application/pdf') throw new BadRequestException('Yalnız fotoğraf (JPG, PNG, WebP) yüklenebilir.');
    if (check.size > FEATURED_IMAGE_MAX_BYTES) throw new BadRequestException(`Görsel en çok ${FEATURED_IMAGE_MAX_BYTES / 1024 / 1024} MB olabilir.`);
    const rows: { kind: string }[] = await updateReturning(this.ds,
      `UPDATE shop_showcase_items SET image = $3, image_mime = $4, updated_at = now()
        WHERE id = $1 AND shop_id = $2 AND deleted_at IS NULL AND kind = 'card' RETURNING kind`,
      [itemId, shopId, await keepFile(file!.buffer!), check.mime],
    );
    if (!rows.length) throw new NotFoundException('Kart bulunamadı (görsel yalnız kart türünde olur).');
  }

  async removeFeaturedImage(shopId: string, itemId: string): Promise<void> {
    const rows: unknown[] = await updateReturning(this.ds,
      `UPDATE shop_showcase_items SET image = NULL, image_mime = NULL, updated_at = now() WHERE id = $1 AND shop_id = $2 AND deleted_at IS NULL RETURNING id`,
      [itemId, shopId],
    );
    if (!rows.length) throw new NotFoundException('Öğe bulunamadı.');
  }

  // ── Gelen yorumlar ─────────────────────────────────────────────────

  async incomingReviews(shopId: string, q: PageDto): Promise<PaginatedResult<Record<string, unknown>>> {
    const [{ n }]: { n: string }[] = await this.ds.query(`SELECT COUNT(*) AS n FROM shop_reviews WHERE shop_id = $1 AND deleted_at IS NULL`, [shopId]);
    const rows: Record<string, unknown>[] = await this.ds.query(
      `SELECT id, author_kind, author_name, rating, body, verified, status, reply_text, reply_at, open_reports, created_at, updated_at
         FROM shop_reviews WHERE shop_id = $1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
      [shopId, q.limit, q.skip],
    );
    const items = rows.map((r) => ({
      id: String(r.id),
      authorKind: r.author_kind,
      authorName: r.author_name,
      rating: Number(r.rating),
      body: r.body,
      verified: !!r.verified,
      status: r.status,
      reply: r.reply_text ? { text: r.reply_text, at: new Date(r.reply_at as string).toISOString() } : null,
      createdAt: new Date(r.created_at as string).toISOString(),
      updatedAt: new Date(r.updated_at as string).toISOString(),
    }));
    return buildPaginatedResult(items, Number(n), q.page, q.limit);
  }

  /** Yoruma işletme yanıtı (tek; yeniden yazılırsa değişir). Yalnız bu işletmenin, gizlenmemiş yorumuna. */
  async reply(shopId: string, reviewId: string, userId: string, dto: ReplyDto) {
    const rows: unknown[] = await updateReturning(this.ds,
      `UPDATE shop_reviews SET reply_text = $3, reply_at = now(), reply_by_id = $4
        WHERE id = $1 AND shop_id = $2 AND deleted_at IS NULL AND status = 'visible' RETURNING id`,
      [reviewId, shopId, dto.text, userId],
    );
    if (!rows.length) throw new NotFoundException('Yorum bulunamadı.');
    return { ok: true };
  }

  async removeReply(shopId: string, reviewId: string): Promise<void> {
    const rows: unknown[] = await updateReturning(this.ds,
      `UPDATE shop_reviews SET reply_text = NULL, reply_at = NULL, reply_by_id = NULL
        WHERE id = $1 AND shop_id = $2 AND deleted_at IS NULL RETURNING id`,
      [reviewId, shopId],
    );
    if (!rows.length) throw new NotFoundException('Yorum bulunamadı.');
  }
}
