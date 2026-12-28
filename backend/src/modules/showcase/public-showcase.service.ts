import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { buildPaginatedResult, PaginatedResult } from '../../common/dto/paginated-result';
import { foldedWords, foldTr, sqlFold } from '../../common/utils/search.util';
import { normalizePhone } from '../../common/utils/phone.util';
import { GeoService } from '../geo/geo.service';
import { PageDto, QueryPublicShopsDto } from './dto/showcase.dto';
import { ShowcaseFlagsService } from './showcase-flags.service';
import { ACTIVE_ITEM_SQL, BAYES_SQL, PUBLIC_SHOP_SQL, RATING_JOIN_SQL } from './showcase.sql';
import { bayesScore } from './showcase.util';
import { openFile } from '../../common/files/file-store';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface PublicShopCard {
  slug: string;
  name: string;
  intro: string | null;
  province: string | null;
  district: string | null;
  labels: { id: string; name: string }[];
  hasLogo: boolean;
  coverPhotoId: string | null;
  featured: boolean;
  rating: { average: number; count: number; score: number };
}

export interface PublicPriceType {
  id: string;
  name: string;
  group: string;
  unit: string;
  measureLabel: string | null;
  tiers: { name: string; minMeasure: number | null; maxMeasure: number | null; unit: string; price: number; currency: string }[];
}

/**
 * Herkese açık vitrin okumaları (oturumsuz erişilebilir). SIZINTI KURALI: yalnız `PUBLIC_SHOP_SQL` ile açık sayılan
 * işletmeler ve yalnız aşağıda adıyla seçilen alanlar döner — cari, fiyat, stok, kullanıcı/e-posta, dahili kimlik yok.
 * (Yorum yazarının kullanıcı kimliği, işletmenin dahili kimliği yanıta girmez; kimlik olarak slug kullanılır.)
 */
@Injectable()
export class PublicShowcaseService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly flags: ShowcaseFlagsService,
    private readonly geo: GeoService,
  ) {}

  private async enabled(): Promise<boolean> {
    return (await this.flags.get()).showcaseEnabled;
  }

  private card(r: Record<string, unknown>, labels: Map<string, { id: string; name: string }[]>, reviewsOn: boolean): PublicShopCard {
    const n = reviewsOn ? Number(r.n ?? 0) : 0;
    const avg = n ? Number(r.avg ?? 0) : 0;
    return {
      slug: String(r.slug),
      name: String(r.name),
      intro: r.intro ? String(r.intro).slice(0, 200) : null,
      province: (r.province as string) ?? null,
      district: (r.district as string) ?? null,
      labels: labels.get(String(r.id)) ?? [],
      hasLogo: !!r.has_logo,
      coverPhotoId: (r.cover_photo_id as string) ?? null,
      featured: !!r.featured,
      rating: { average: Math.round(avg * 10) / 10, count: n, score: Math.round(bayesScore(avg, n) * 100) / 100 },
    };
  }

  private async labelsOf(shopIds: string[]): Promise<Map<string, { id: string; name: string }[]>> {
    const out = new Map<string, { id: string; name: string }[]>();
    if (!shopIds.length) return out;
    const rows: { shop_id: string; id: string; name: string }[] = await this.ds.query(
      `SELECT sl.shop_id, bl.id, bl.name FROM shop_labels sl
         JOIN business_labels bl ON bl.id = sl.label_id AND bl.deleted_at IS NULL AND bl.is_active
        WHERE sl.shop_id = ANY($1) ORDER BY bl.sort_order, bl.name`,
      [shopIds],
    );
    for (const r of rows) out.set(r.shop_id, [...(out.get(r.shop_id) ?? []), { id: r.id, name: r.name }]);
    return out;
  }

  /** Sayfalı işletme listesi: il/ilçe/iş kolu/arama süzgeci; sıralama öne çıkanlar → Bayes puanı. */
  async list(q: QueryPublicShopsDto): Promise<PaginatedResult<PublicShopCard>> {
    const flags = await this.flags.get();
    if (!flags.showcaseEnabled) return buildPaginatedResult([], 0, q.page, q.limit);
    const params: unknown[] = [];
    const add = (v: unknown) => (params.push(v), `$${params.length}`);
    const where = [PUBLIC_SHOP_SQL];

    if (q.il) where.push(`${sqlFold('s.province')} = ${add(foldTr(this.geo.canonicalProvince(q.il) ?? q.il))}`);
    if (q.ilce) where.push(`${sqlFold('s.district')} = ${add(foldTr(q.ilce))}`);
    if (q.label) {
      where.push(
        UUID_RE.test(q.label)
          ? `EXISTS (SELECT 1 FROM shop_labels sl WHERE sl.shop_id = s.id AND sl.label_id = ${add(q.label)}::uuid)`
          : `EXISTS (SELECT 1 FROM shop_labels sl JOIN business_labels bl ON bl.id = sl.label_id AND bl.deleted_at IS NULL
                      WHERE sl.shop_id = s.id AND ${sqlFold('bl.name')} = ${add(foldTr(q.label))})`,
      );
    }
    for (const w of foldedWords(q.q)) {
      const p = add(`%${w}%`);
      where.push(
        `(${sqlFold('s.name')} LIKE ${p} ESCAPE '\\' OR ${sqlFold('p.intro')} LIKE ${p} ESCAPE '\\'
          OR ${sqlFold('s.province')} LIKE ${p} ESCAPE '\\' OR ${sqlFold('s.district')} LIKE ${p} ESCAPE '\\'
          OR EXISTS (SELECT 1 FROM shop_labels sl JOIN business_labels bl ON bl.id = sl.label_id AND bl.deleted_at IS NULL
                      WHERE sl.shop_id = s.id AND ${sqlFold('bl.name')} LIKE ${p} ESCAPE '\\'))`,
      );
    }
    const cond = where.join(' AND ');
    // Yorumlar kapalıysa (sistem ya da işletme) puan 0 sayılır: sıralama da yorumsuz hâle düşer.
    const ratingJoin = flags.reviewsEnabled ? RATING_JOIN_SQL : `LEFT JOIN (SELECT NULL::uuid AS shop_id, 0::bigint AS n, 0::float8 AS avg WHERE false) r ON r.shop_id = s.id`;
    const featuredSql = `EXISTS (SELECT 1 FROM shop_showcase_items i WHERE i.shop_id = s.id AND ${ACTIVE_ITEM_SQL})`;
    const from = `shops s JOIN shop_profiles p ON p.shop_id = s.id AND p.deleted_at IS NULL ${ratingJoin}`;

    const [{ n }]: { n: string }[] = await this.ds.query(`SELECT COUNT(*) AS n FROM ${from} WHERE ${cond}`, params);

    const bayes = BAYES_SQL;
    const order: Record<string, string> = {
      featured: `featured DESC, ${bayes} DESC, COALESCE(r.n, 0) DESC, ${sqlFold('s.name')}`,
      rating: `${bayes} DESC, COALESCE(r.n, 0) DESC, ${sqlFold('s.name')}`,
      reviews: `COALESCE(r.n, 0) DESC, ${bayes} DESC, ${sqlFold('s.name')}`,
      name: `${sqlFold('s.name')}`,
      new: `p.created_at DESC`,
    };
    const rows: Record<string, unknown>[] = await this.ds.query(
      `SELECT s.id, s.name, s.province, s.district, p.slug, p.intro, p.reviews_enabled, r.n, r.avg,
              ${featuredSql} AS featured,
              EXISTS (SELECT 1 FROM app_settings a WHERE a.shop_id = s.id AND a.business_logo_at IS NOT NULL AND a.deleted_at IS NULL) AS has_logo,
              (SELECT ph.id FROM shop_profile_photos ph WHERE ph.shop_id = s.id AND ph.deleted_at IS NULL ORDER BY ph.sort_order, ph.created_at LIMIT 1) AS cover_photo_id
         FROM ${from} WHERE ${cond}
        ORDER BY ${order[q.sort ?? 'featured']}, s.id
        LIMIT ${add(q.limit)} OFFSET ${add(q.skip)}`,
      params,
    );
    const labels = await this.labelsOf(rows.map((r) => String(r.id)));
    return buildPaginatedResult(
      rows.map((r) => this.card(r, labels, flags.reviewsEnabled)),
      Number(n),
      q.page,
      q.limit,
    );
  }

  /** Süzgeç seçenekleri: açık profillerin il/iş kolu dağılımı. */
  async facets(il?: string) {
    if (!(await this.enabled())) return { provinces: [], districts: [], labels: [] };
    const from = `shops s JOIN shop_profiles p ON p.shop_id = s.id AND p.deleted_at IS NULL`;
    const [prov, dist, lab] = await Promise.all([
      this.ds.query(`SELECT s.province AS name, COUNT(*) AS n FROM ${from} WHERE ${PUBLIC_SHOP_SQL} AND s.province IS NOT NULL GROUP BY s.province ORDER BY s.province`) as Promise<
        { name: string; n: string }[]
      >,
      il
        ? (this.ds.query(
            `SELECT s.district AS name, COUNT(*) AS n FROM ${from} WHERE ${PUBLIC_SHOP_SQL} AND ${sqlFold('s.province')} = $1 AND s.district IS NOT NULL GROUP BY s.district ORDER BY s.district`,
            [foldTr(this.geo.canonicalProvince(il) ?? il)],
          ) as Promise<{ name: string; n: string }[]>)
        : Promise.resolve([] as { name: string; n: string }[]),
      this.ds.query(
        `SELECT bl.id, bl.name, COUNT(DISTINCT s.id) AS n FROM business_labels bl
           JOIN shop_labels sl ON sl.label_id = bl.id
           JOIN shops s ON s.id = sl.shop_id
           JOIN shop_profiles p ON p.shop_id = s.id AND p.deleted_at IS NULL
          WHERE bl.deleted_at IS NULL AND bl.is_active AND ${PUBLIC_SHOP_SQL}
          GROUP BY bl.id, bl.name, bl.sort_order ORDER BY bl.sort_order, bl.name`,
      ) as Promise<{ id: string; name: string; n: string }[]>,
    ]);
    return {
      provinces: prov.map((r) => ({ name: r.name, count: Number(r.n) })),
      districts: dist.map((r) => ({ name: r.name, count: Number(r.n) })),
      labels: lab.map((r) => ({ id: r.id, name: r.name, count: Number(r.n) })),
    };
  }

  /** Slug ile açık işletme satırı (iç kimlikle); açık değilse 404. */
  private async open(slug: string) {
    if (!(await this.enabled())) throw new NotFoundException('İşletme bulunamadı.');
    const rows: Record<string, unknown>[] = await this.ds.query(
      `SELECT s.id, s.name, s.province, s.district, s.phone, s.website, s.created_at AS member_since,
              p.slug, p.intro, p.hours, p.whatsapp, p.contact_show, p.reviews_enabled, p.can_review,
              p.quote_requests_enabled AND COALESCE((s.features ->> 'customerRequests')::boolean, true) AS accepts_requests
         FROM shops s JOIN shop_profiles p ON p.shop_id = s.id AND p.deleted_at IS NULL
        WHERE p.slug = $1 AND ${PUBLIC_SHOP_SQL}`,
      [String(slug).toLowerCase()],
    );
    if (!rows[0]) throw new NotFoundException('İşletme bulunamadı.');
    return rows[0];
  }

  /** Teklif isteğinin gideceği işletme (iç kimlik dışarı dönmez); düğmeyi açmış ve "müşteri talepleri" özelliği açıksa alır. */
  async requestTarget(slug: string): Promise<{ shopId: string; accepts: boolean }> {
    const s = await this.open(slug);
    return { shopId: String(s.id), accepts: s.accepts_requests === true };
  }

  /** Profil sayfası verisi. İletişim bilgileri YALNIZ işletmenin görünür dediği kadarıyla. */
  async detail(slug: string) {
    const s = await this.open(slug);
    const id = String(s.id);
    const flags = await this.flags.get();
    const showReviews = flags.reviewsEnabled && !!s.reviews_enabled;
    const [labels, photos, logo, ratingRows, dist, item] = await Promise.all([
      this.labelsOf([id]),
      this.ds.query(`SELECT id FROM shop_profile_photos WHERE shop_id = $1 AND deleted_at IS NULL ORDER BY sort_order, created_at`, [id]) as Promise<{ id: string }[]>,
      this.ds.query(`SELECT 1 FROM app_settings WHERE shop_id = $1 AND business_logo_at IS NOT NULL AND deleted_at IS NULL LIMIT 1`, [id]) as Promise<unknown[]>,
      showReviews
        ? (this.ds.query(`SELECT COUNT(*) AS n, COALESCE(AVG(rating), 0)::float8 AS avg FROM shop_reviews WHERE shop_id = $1 AND deleted_at IS NULL AND status = 'visible'`, [id]) as Promise<
            { n: string; avg: number }[]
          >)
        : Promise.resolve([{ n: '0', avg: 0 }]),
      showReviews
        ? (this.ds.query(`SELECT rating, COUNT(*) AS n FROM shop_reviews WHERE shop_id = $1 AND deleted_at IS NULL AND status = 'visible' GROUP BY rating`, [id]) as Promise<
            { rating: number; n: string }[]
          >)
        : Promise.resolve([] as { rating: number; n: string }[]),
      this.ds.query(
        `SELECT i.id, i.kind, i.title, i.body, i.image_mime IS NOT NULL AS has_image FROM shop_showcase_items i
          WHERE i.shop_id = $1 AND ${ACTIVE_ITEM_SQL} ORDER BY i.created_at DESC LIMIT 1`,
        [id],
      ) as Promise<{ id: string; kind: string; title: string | null; body: string | null; has_image: boolean }[]>,
    ]);
    const show = (s.contact_show ?? {}) as { phone?: boolean; whatsapp?: boolean; website?: boolean };
    const wa = show.whatsapp && s.whatsapp ? normalizePhone(String(s.whatsapp)) : null;
    const n = Number(ratingRows[0]?.n ?? 0);
    const avg = n ? Number(ratingRows[0].avg) : 0;
    const distribution = [1, 2, 3, 4, 5].map((star) => ({ stars: star, count: Number(dist.find((d) => Number(d.rating) === star)?.n ?? 0) }));
    return {
      slug: String(s.slug),
      name: String(s.name),
      intro: (s.intro as string) ?? null,
      province: (s.province as string) ?? null,
      district: (s.district as string) ?? null,
      hours: (s.hours as unknown) ?? null,
      contact: {
        phone: show.phone ? ((s.phone as string) ?? null) : null,
        whatsapp: wa ? { number: wa, link: `https://wa.me/${wa}` } : null,
        website: show.website ? ((s.website as string) ?? null) : null,
      },
      labels: labels.get(id) ?? [],
      hasLogo: logo.length > 0,
      photoIds: photos.map((p) => p.id),
      quoteRequests: s.accepts_requests === true,
      memberSince: new Date(s.member_since as string).toISOString(),
      reviews: {
        enabled: showReviews,
        count: n,
        average: Math.round(avg * 10) / 10,
        score: Math.round(bayesScore(avg, n) * 100) / 100,
        distribution,
      },
      featured: item[0] ? { id: item[0].id, kind: item[0].kind, title: item[0].title, body: item[0].body, hasImage: item[0].has_image } : null,
    };
  }

  /**
   * Vitrin fiyat hesaplayıcısı: yalnız işletmenin "vitrinde göster" dediği etkin hizmet türleri ve
   * kademe fiyatları (başka hiçbir fiyat/stok bilgisi dönmez). Tahmini fiyattır.
   */
  async priceList(slug: string): Promise<PublicPriceType[]> {
    const s = await this.open(slug);
    const rows: {
      tid: string; tname: string; unit: string; measure_label: string | null; gname: string;
      tier: string; min_measure: string | null; max_measure: string | null; tunit: string | null; price: string; currency: string;
    }[] = await this.ds.query(
      `SELECT t.id AS tid, t.name AS tname, t.unit, t.measure_label, g.name AS gname,
              r.name AS tier, r.min_measure, r.max_measure, r.unit AS tunit, r.price, r.currency
         FROM service_types t
         JOIN service_groups g ON g.id = t.group_id AND g.deleted_at IS NULL AND g.is_active
         JOIN service_tiers r ON r.type_id = t.id AND r.deleted_at IS NULL
        WHERE t.shop_id = $1 AND t.deleted_at IS NULL AND t.is_active AND t.show_on_showcase
        ORDER BY g.sort_order, g.name, t.sort_order, t.name, r.sort_order, r.min_measure NULLS FIRST`,
      [String(s.id)],
    );
    const types = new Map<string, PublicPriceType>();
    for (const r of rows) {
      const t = types.get(r.tid) ?? { id: r.tid, name: r.tname, group: r.gname, unit: r.unit, measureLabel: r.measure_label, tiers: [] };
      t.tiers.push({
        name: r.tier,
        minMeasure: r.min_measure != null ? Number(r.min_measure) : null,
        maxMeasure: r.max_measure != null ? Number(r.max_measure) : null,
        unit: r.tunit ?? r.unit,
        price: Number(r.price),
        currency: r.currency,
      });
      types.set(r.tid, t);
    }
    return [...types.values()];
  }

  /** Yayındaki yorumlar (gizlenenler ve silinenler yok). Yazarın dahili kimliği dönmez. */
  async reviews(slug: string, q: PageDto) {
    const s = await this.open(slug);
    const flags = await this.flags.get();
    if (!flags.reviewsEnabled || !s.reviews_enabled) return buildPaginatedResult([], 0, q.page, q.limit);
    const id = String(s.id);
    const [{ n }]: { n: string }[] = await this.ds.query(`SELECT COUNT(*) AS n FROM shop_reviews WHERE shop_id = $1 AND deleted_at IS NULL AND status = 'visible'`, [id]);
    const rows: Record<string, unknown>[] = await this.ds.query(
      `SELECT id, author_kind, author_name, rating, body, verified, reply_text, reply_at, created_at, updated_at
         FROM shop_reviews WHERE shop_id = $1 AND deleted_at IS NULL AND status = 'visible'
        ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
      [id, q.limit, q.skip],
    );
    return buildPaginatedResult(
      rows.map((r) => ({
        id: String(r.id),
        authorKind: r.author_kind as string,
        authorName: String(r.author_name),
        rating: Number(r.rating),
        body: String(r.body),
        verified: !!r.verified,
        reply: r.reply_text ? { text: String(r.reply_text), at: new Date(r.reply_at as string).toISOString() } : null,
        createdAt: new Date(r.created_at as string).toISOString(),
        edited: this.editedByAuthor(r),
      })),
      Number(n),
      q.page,
      q.limit,
    );
  }

  /** Yazar yorumu sonradan değiştirdi mi? Eski kayıtlarda işletmenin yanıtı da `updated_at`i değiştirmişti: o an düzenleme sayılmaz. */
  private editedByAuthor(r: Record<string, unknown>): boolean {
    const at = (v: unknown) => (v ? new Date(v as string).getTime() : 0);
    return at(r.updated_at) - at(r.created_at) > 60_000 && at(r.updated_at) !== at(r.reply_at);
  }

  /** Öne çıkanlar şeridi: etkin öğeler, açık işletmelerle (en yeni üstte, en çok 12). */
  async showcase() {
    if (!(await this.enabled())) return { items: [] };
    const rows: Record<string, unknown>[] = await this.ds.query(
      `SELECT i.id, i.kind, i.title, i.body, i.image_mime IS NOT NULL AS has_image, i.ends_at,
              s.name, s.province, s.district, p.slug,
              EXISTS (SELECT 1 FROM app_settings a WHERE a.shop_id = s.id AND a.business_logo_at IS NOT NULL AND a.deleted_at IS NULL) AS has_logo
         FROM shop_showcase_items i
         JOIN shops s ON s.id = i.shop_id
         JOIN shop_profiles p ON p.shop_id = s.id AND p.deleted_at IS NULL
        WHERE ${ACTIVE_ITEM_SQL} AND ${PUBLIC_SHOP_SQL}
        ORDER BY i.created_at DESC LIMIT 12`,
    );
    return {
      items: rows.map((r) => ({
        id: String(r.id),
        kind: r.kind as string,
        title: (r.title as string) ?? null,
        body: (r.body as string) ?? null,
        hasImage: !!r.has_image,
        endsAt: r.ends_at ? new Date(r.ends_at as string).toISOString() : null,
        shop: { slug: String(r.slug), name: String(r.name), province: (r.province as string) ?? null, district: (r.district as string) ?? null, hasLogo: !!r.has_logo },
      })),
    };
  }

  // ── Görseller ──────────────────────────────────────────────────────

  async logo(slug: string): Promise<Buffer> {
    const s = await this.open(slug);
    const rows: { business_logo: Buffer | null }[] = await this.ds.query(
      `SELECT business_logo FROM app_settings WHERE shop_id = $1 AND business_logo IS NOT NULL AND deleted_at IS NULL LIMIT 1`,
      [String(s.id)],
    );
    if (!rows[0]?.business_logo) throw new NotFoundException('Logo yok.');
    return rows[0].business_logo;
  }

  async photo(slug: string, photoId: string): Promise<{ mime: string; data: Buffer }> {
    const s = await this.open(slug);
    const rows: { mime_type: string; data: Buffer }[] = await this.ds.query(
      `SELECT mime_type, data FROM shop_profile_photos WHERE id = $1 AND shop_id = $2 AND deleted_at IS NULL`,
      [photoId, String(s.id)],
    );
    if (!rows[0]) throw new NotFoundException('Fotoğraf bulunamadı.');
    return { mime: rows[0].mime_type, data: await openFile(rows[0].data) };
  }

  async itemImage(itemId: string): Promise<{ mime: string; data: Buffer }> {
    if (!(await this.enabled())) throw new NotFoundException('Görsel bulunamadı.');
    const rows: { image_mime: string; image: Buffer }[] = await this.ds.query(
      `SELECT i.image_mime, i.image FROM shop_showcase_items i
         JOIN shops s ON s.id = i.shop_id JOIN shop_profiles p ON p.shop_id = s.id AND p.deleted_at IS NULL
        WHERE i.id = $1 AND i.image IS NOT NULL AND ${ACTIVE_ITEM_SQL} AND ${PUBLIC_SHOP_SQL}`,
      [itemId],
    );
    if (!rows[0]) throw new NotFoundException('Görsel bulunamadı.');
    return { mime: rows[0].image_mime, data: await openFile(rows[0].image) };
  }
}
