import { API_URL, api } from './client';
import type { Paginated } from '../types';

/**
 * Vitrin: herkese açık işletme sayfaları, yorumlar ve öne çıkarma.
 * Herkese açık uçlar oturum istemez (kimlik: kısa ad / slug); işletme ve müşteri uçları oturumludur.
 */

// ── Ortak türler ─────────────────────────────────────────────────────

export interface ShopLabel {
  id: string;
  name: string;
}

export interface RatingSummary {
  average: number;
  count: number;
  /** Sıralamada kullanılan Bayes (ağırlıklı) puan. */
  score: number;
}

export interface PublicShopCard {
  slug: string;
  name: string;
  intro: string | null;
  province: string | null;
  district: string | null;
  labels: ShopLabel[];
  hasLogo: boolean;
  coverPhotoId: string | null;
  featured: boolean;
  rating: RatingSummary;
}

export interface PublicFacets {
  provinces: { name: string; count: number }[];
  districts: { name: string; count: number }[];
  labels: { id: string; name: string; count: number }[];
}

export type PublicSort = 'featured' | 'rating' | 'reviews' | 'name' | 'new';

export const PUBLIC_SORT_LABELS: Record<PublicSort, string> = {
  featured: 'Öne çıkanlar',
  rating: 'En yüksek puan',
  reviews: 'En çok yorum',
  name: 'Ada göre',
  new: 'En yeni',
};

export interface DayHours {
  closed: boolean;
  open?: string;
  close?: string;
}

export interface PublicShopDetail {
  slug: string;
  name: string;
  intro: string | null;
  province: string | null;
  district: string | null;
  hours: DayHours[] | null;
  contact: {
    phone: string | null;
    whatsapp: { number: string; link: string } | null;
    website: string | null;
  };
  labels: ShopLabel[];
  hasLogo: boolean;
  photoIds: string[];
  /** İşletme vitrinden teklif isteği alıyor mu? */
  quoteRequests: boolean;
  memberSince: string;
  reviews: {
    enabled: boolean;
    count: number;
    average: number;
    score: number;
    distribution: { stars: number; count: number }[];
  };
  featured: { id: string; kind: 'profile' | 'card'; title: string | null; body: string | null; hasImage: boolean } | null;
}

/** Yorumu yazan: müşteri hesabı ya da işletme (sunucudaki değerler). */
export type ReviewAuthorKind = 'account' | 'shop';

export interface PublicReview {
  id: string;
  authorKind: ReviewAuthorKind;
  authorName: string;
  rating: number;
  body: string;
  verified: boolean;
  reply: { text: string; at: string } | null;
  createdAt: string;
  edited: boolean;
}

export interface ShowcaseStripItem {
  id: string;
  kind: 'profile' | 'card';
  title: string | null;
  body: string | null;
  hasImage: boolean;
  endsAt: string | null;
  shop: { slug: string; name: string; province: string | null; district: string | null; hasLogo: boolean };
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

export interface MyReviewState {
  review: MyReview | null;
  allowed: boolean;
  reason: string | null;
}

export const REPORT_REASONS = ['abuse', 'false', 'spam', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  abuse: 'Hakaret ya da uygunsuz dil',
  spam: 'Reklam / istenmeyen içerik',
  false: 'Gerçeğe aykırı / sahte yorum',
  other: 'Diğer',
};

export const REVIEW_MIN_LEN = 3;
export const REVIEW_MAX_LEN = 1000;

// ── Saf yardımcılar (testli) ─────────────────────────────────────────

export const DAY_NAMES = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];

/** Varsayılan haftalık saat: hafta içi 09:00-18:00, cumartesi 09:00-14:00, pazar kapalı. */
export function defaultHours(): DayHours[] {
  return DAY_NAMES.map((_, i) =>
    i < 5 ? { closed: false, open: '09:00', close: '18:00' } : i === 5 ? { closed: false, open: '09:00', close: '14:00' } : { closed: true },
  );
}

/** "Pzt-Cum 09:00-18:00 · Cmt 09:00-14:00 · Pazar kapalı" gibi sıkıştırılmış çalışma saati özeti. */
export function hoursSummary(hours: DayHours[] | null | undefined): string {
  if (!hours || hours.length !== 7) return '';
  const short = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
  const label = (d: DayHours) => (d.closed ? 'kapalı' : `${d.open}-${d.close}`);
  const out: string[] = [];
  let start = 0;
  for (let i = 1; i <= 7; i++) {
    if (i < 7 && label(hours[i]) === label(hours[start])) continue;
    const span = i - 1 === start ? short[start] : `${short[start]}-${short[i - 1]}`;
    out.push(`${span} ${label(hours[start])}`);
    start = i;
  }
  return out.join(' · ');
}

/** Yorum metni uygun uzunlukta mı? Hata iletisi ya da null. */
export function reviewTextProblem(body: string): string | null {
  const n = body.trim().length;
  if (n < REVIEW_MIN_LEN) return `Yorum en az ${REVIEW_MIN_LEN} karakter olmalı.`;
  if (n > REVIEW_MAX_LEN) return `Yorum en çok ${REVIEW_MAX_LEN} karakter olabilir.`;
  return null;
}

/** Kısa ad önerisi: Türkçe harfleri sadeleştirir. Sunucudaki makeSlug ile aynı kurallar (yalnız ön izleme). */
export function slugProblem(slug: string): string | null {
  if (slug.length < 3 || slug.length > 60) return 'Kısa ad 3-60 karakter olmalı.';
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return 'Yalnız küçük harf (a-z), rakam ve tek tire kullanılabilir; tireyle başlayıp bitemez.';
  return null;
}

/** Web sitesi adresi tıklanabilir bağlantı olsun: yalnız http/https; şemasızsa https eklenir, başka şema (javascript: vb.) reddedilir. */
export function safeWebUrl(raw: string | null | undefined): string | null {
  const v = (raw ?? '').trim();
  if (!v) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(v) && !/^https?:\/\//i.test(v)) return null;
  const url = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Yıldız dizgesi: 4 → "★★★★☆". */
export function stars(n: number): string {
  const v = Math.max(0, Math.min(5, Math.round(n)));
  return '★'.repeat(v) + '☆'.repeat(5 - v);
}

/** Herkese açık görsel adresleri (oturum gerekmez; <img src> ile kullanılır). */
export const publicImage = {
  logo: (slug: string) => `${API_URL}/public/shops/${encodeURIComponent(slug)}/logo`,
  photo: (slug: string, id: string) => `${API_URL}/public/shops/${encodeURIComponent(slug)}/photos/${id}`,
  item: (id: string) => `${API_URL}/public/showcase/items/${id}/image`,
};

/** Profil sayfası yolu. */
export const shopPath = (slug: string) => `/i/${encodeURIComponent(slug)}`;

// ── Herkese açık uçlar ───────────────────────────────────────────────

export interface PublicShopQuery {
  il?: string;
  ilce?: string;
  label?: string;
  q?: string;
  sort?: PublicSort;
  page?: number;
  limit?: number;
}

const clean = <T extends object>(p: T): Partial<T> =>
  Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined && v !== '' && v !== null)) as Partial<T>;

export interface PublicPriceTier {
  name: string;
  minMeasure: number | null;
  maxMeasure: number | null;
  unit: string;
  price: number;
  currency: string;
}

export interface PublicPriceType {
  id: string;
  name: string;
  group: string;
  unit: string;
  measureLabel: string | null;
  tiers: PublicPriceTier[];
}

export const publicShowcase = {
  async list(q: PublicShopQuery): Promise<Paginated<PublicShopCard>> {
    return (await api.get<Paginated<PublicShopCard>>('/public/shops', { params: clean(q) })).data;
  },
  async facets(il?: string): Promise<PublicFacets> {
    return (await api.get<PublicFacets>('/public/shops/facets', { params: clean({ il }) })).data;
  },
  async detail(slug: string): Promise<PublicShopDetail> {
    return (await api.get<PublicShopDetail>(`/public/shops/${encodeURIComponent(slug)}`)).data;
  },
  async reviews(slug: string, page = 1, limit = 10): Promise<Paginated<PublicReview>> {
    return (await api.get<Paginated<PublicReview>>(`/public/shops/${encodeURIComponent(slug)}/reviews`, { params: { page, limit } })).data;
  },
  /** Fiyat hesaplayıcı: işletmenin vitrinde gösterdiği hizmet fiyatları. */
  async prices(slug: string): Promise<PublicPriceType[]> {
    return (await api.get<PublicPriceType[]>(`/public/shops/${encodeURIComponent(slug)}/prices`)).data;
  },
  /** Üye olmadan teklif isteği: işletmenin "Gelen talepler"ine düşer. */
  async requestQuote(
    slug: string,
    body: { serviceTypeId: string; measure?: number; quantity: number; name: string; phone: string; note: string | null; accepted: boolean },
  ): Promise<void> {
    await api.post(`/public/shops/${encodeURIComponent(slug)}/quote-requests`, body, { silent: true });
  },
  async strip(): Promise<{ items: ShowcaseStripItem[] }> {
    return (await api.get<{ items: ShowcaseStripItem[] }>('/public/showcase')).data;
  },
};

// ── Yorum yazma (müşteri hesabı ya da işletme yöneticisi) ────────────

export type ReviewAs = 'customer' | 'business';

/** Yazar türüne göre yol: müşteri hesabı kendi ucunu, işletme yöneticisi X-Shop-Id'li ucu kullanır. */
const reviewBase = (as: ReviewAs, slug: string) =>
  as === 'customer' ? `/customer-reviews/shops/${encodeURIComponent(slug)}` : `/showcase/reviews/of/${encodeURIComponent(slug)}`;

export const reviewApi = {
  async mine(as: ReviewAs, slug: string): Promise<MyReviewState> {
    return (await api.get<MyReviewState>(`${reviewBase(as, slug)}/mine`)).data;
  },
  async save(as: ReviewAs, slug: string, body: { rating: number; body: string }): Promise<MyReview> {
    return (await api.put<MyReview>(reviewBase(as, slug), body)).data;
  },
  async remove(as: ReviewAs, slug: string): Promise<void> {
    await api.delete(reviewBase(as, slug));
  },
  async report(as: ReviewAs, reviewId: string, body: { reason: ReportReason; note?: string | null }): Promise<void> {
    await api.post(as === 'customer' ? `/customer-reviews/${reviewId}/report` : `/showcase/reviews/${reviewId}/report`, body);
  },
};

// ── İşletme: profil ve vitrin yönetimi ───────────────────────────────

export interface FeaturedItem {
  id: string;
  kind: 'profile' | 'card';
  title: string | null;
  body: string | null;
  hasImage: boolean;
  isActive: boolean;
  live: boolean;
  endsAt: string | null;
  createdAt: string;
}

export interface FeaturedSlots {
  limit: number | null;
  used: number;
  remaining: number | null;
}

export interface ShowcaseProfile {
  shopId: string;
  shopName: string;
  slug: string;
  path: string;
  isPublic: boolean;
  intro: string | null;
  hours: DayHours[] | null;
  whatsapp: string | null;
  contactShow: { phone: boolean; whatsapp: boolean; website: boolean };
  reviewsEnabled: boolean;
  canReview: boolean;
  /** Vitrinden teklif isteği: açık mı, özellik izinli mi, vitrinde hizmet var mı. */
  quoteRequests: { enabled: boolean; allowed: boolean; hasServices: boolean };
  moderation: { hidden: boolean; note: string | null };
  shop: { province: string | null; district: string | null; phone: string | null; website: string | null };
  labels: ShopLabel[];
  hasLogo: boolean;
  photos: { id: string; fileName: string; size: number }[];
  photoLimit: { max: number; maxBytes: number };
  rating: { average: number; count: number };
  featured: FeaturedItem[];
  featuredSlots: FeaturedSlots;
  platform: { showcaseEnabled: boolean; reviewsEnabled: boolean };
}

export type ShowcaseProfilePatch = Partial<{
  isPublic: boolean;
  slug: string;
  intro: string | null;
  hours: DayHours[] | null;
  whatsapp: string | null;
  contactShow: { phone?: boolean; whatsapp?: boolean; website?: boolean };
  reviewsEnabled: boolean;
  canReview: boolean;
  quoteRequestsEnabled: boolean;
}>;

export interface FeaturedInput {
  kind: 'profile' | 'card';
  title?: string | null;
  body?: string | null;
  endsAt?: string | null;
}

export interface IncomingReview {
  id: string;
  authorKind: ReviewAuthorKind;
  authorName: string;
  rating: number;
  body: string;
  verified: boolean;
  status: 'visible' | 'hidden' | string;
  reply: { text: string; at: string } | null;
  createdAt: string;
  updatedAt: string;
}

export const showcaseApi = {
  async profile(): Promise<ShowcaseProfile> {
    return (await api.get<ShowcaseProfile>('/showcase/profile')).data;
  },
  async updateProfile(patch: ShowcaseProfilePatch): Promise<ShowcaseProfile> {
    return (await api.patch<ShowcaseProfile>('/showcase/profile', patch)).data;
  },
  async addPhoto(file: File): Promise<void> {
    const fd = new FormData();
    fd.append('file', file);
    await api.post('/showcase/photos', fd);
  },
  async removePhoto(id: string): Promise<void> {
    await api.delete(`/showcase/photos/${id}`);
  },
  /** Oturumlu görsel: <img> başlık gönderemediğinden blob olarak çekilir. */
  async photoBlob(id: string): Promise<Blob> {
    return (await api.get<Blob>(`/showcase/photos/${id}`, { responseType: 'blob' })).data;
  },
  async createFeatured(input: FeaturedInput): Promise<FeaturedItem> {
    return (await api.post<FeaturedItem>('/showcase/featured', input)).data;
  },
  async updateFeatured(id: string, patch: Partial<FeaturedInput> & { isActive?: boolean }): Promise<FeaturedItem> {
    return (await api.patch<FeaturedItem>(`/showcase/featured/${id}`, patch)).data;
  },
  async removeFeatured(id: string): Promise<void> {
    await api.delete(`/showcase/featured/${id}`);
  },
  async setFeaturedImage(id: string, file: File): Promise<void> {
    const fd = new FormData();
    fd.append('file', file);
    await api.post(`/showcase/featured/${id}/image`, fd);
  },
  async removeFeaturedImage(id: string): Promise<void> {
    await api.delete(`/showcase/featured/${id}/image`);
  },
  async incomingReviews(page = 1, limit = 10): Promise<Paginated<IncomingReview>> {
    return (await api.get<Paginated<IncomingReview>>('/showcase/reviews', { params: { page, limit } })).data;
  },
  async reply(id: string, text: string): Promise<void> {
    await api.post(`/showcase/reviews/${id}/reply`, { text });
  },
  async removeReply(id: string): Promise<void> {
    await api.delete(`/showcase/reviews/${id}/reply`);
  },
};

// ── Sistem sahibi: moderasyon ────────────────────────────────────────

export interface ShowcaseStats {
  openReports: number;
  hiddenReviews: number;
  publicProfiles: number;
  liveFeatured: number;
}

export type AdminReviewStatus = 'reported' | 'hidden' | 'all';

export interface AdminReview {
  id: string;
  shopName: string;
  slug: string | null;
  authorKind: ReviewAuthorKind;
  authorName: string;
  rating: number;
  body: string;
  verified: boolean;
  status: string;
  hiddenNote: string | null;
  openReports: number;
  reply: string | null;
  reports: { reason: string; note: string | null; status: string; at: string }[];
  createdAt: string;
}

export interface AdminFeatured {
  id: string;
  kind: string;
  title: string | null;
  body: string | null;
  shopName: string;
  slug: string | null;
  live: boolean;
  endsAt: string | null;
  createdAt: string;
}

export interface AdminProfile {
  shopId: string;
  name: string;
  province: string | null;
  district: string | null;
  slug: string;
  isPublic: boolean;
  moderationHidden: boolean;
  moderationNote: string | null;
  photos: number;
  reviews: number;
}

export const showcaseAdminApi = {
  async stats(): Promise<ShowcaseStats> {
    return (await api.get<ShowcaseStats>('/platform/showcase/stats')).data;
  },
  async reviews(status: AdminReviewStatus, page = 1, limit = 10): Promise<Paginated<AdminReview>> {
    return (await api.get<Paginated<AdminReview>>('/platform/showcase/reviews', { params: { status, page, limit } })).data;
  },
  async hideReview(id: string, note: string | null): Promise<void> {
    await api.post(`/platform/showcase/reviews/${id}/hide`, { note });
  },
  async unhideReview(id: string): Promise<void> {
    await api.post(`/platform/showcase/reviews/${id}/unhide`, {});
  },
  async dismissReports(id: string): Promise<void> {
    await api.post(`/platform/showcase/reviews/${id}/dismiss`, {});
  },
  async featured(): Promise<AdminFeatured[]> {
    return (await api.get<AdminFeatured[]>('/platform/showcase/featured')).data;
  },
  async removeFeatured(id: string, note: string | null): Promise<void> {
    await api.delete(`/platform/showcase/featured/${id}`, { data: { note } });
  },
  async profiles(page = 1, limit = 10, search?: string): Promise<Paginated<AdminProfile>> {
    return (await api.get<Paginated<AdminProfile>>('/platform/showcase/profiles', { params: clean({ page, limit, search }) })).data;
  },
  async hideProfile(shopId: string, note: string | null): Promise<void> {
    await api.post(`/platform/showcase/profiles/${shopId}/hide`, { note });
  },
  async unhideProfile(shopId: string): Promise<void> {
    await api.post(`/platform/showcase/profiles/${shopId}/unhide`, {});
  },
};
