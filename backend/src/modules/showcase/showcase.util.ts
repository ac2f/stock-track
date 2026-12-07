import { foldTr } from '../../common/utils/search.util';
import type { DayHours } from './entities/shop-profile.entity';

/** Yorum ve profil sınırları (tek yerde; DTO ve testler bunları kullanır). */
export const REVIEW_MAX_LEN = 1000;
export const REVIEW_MIN_LEN = 3;
export const INTRO_MAX_LEN = 1000;
/** Çok yeni hesaplar yorum yazamaz (toplu sahte yorum açmaya karşı). */
export const MIN_ACCOUNT_AGE_MS = 24 * 60 * 60 * 1000;
/** Bir kullanıcının 24 saatte yazabileceği yeni yorum sayısı (düzenleme sayılmaz). */
export const DAILY_REVIEW_LIMIT = 5;
export const PHOTO_MAX_COUNT = 6;
export const PHOTO_MAX_BYTES = 3 * 1024 * 1024;
export const FEATURED_IMAGE_MAX_BYTES = 2 * 1024 * 1024;

/** Bayes (ağırlıklı) puan: az yorumlu işletme tek 5 yıldızla tepeye çıkmasın. */
export const BAYES_PRIOR_MEAN = 3.5;
export const BAYES_PRIOR_WEIGHT = 5;

/**
 * Basit Bayes ortalaması: (n·ortalama + m·C) / (n + m). n = yorum sayısı, m = önsel ağırlık (sanki m tane C puanlı
 * yorum varmış gibi), C = önsel ortalama. Yorumsuz işletme C'ye eşit olur; yorum çoğaldıkça gerçek ortalamaya yaklaşır.
 * SQL sıralaması (public-showcase.service.ts) aynı formülü kullanır.
 */
export function bayesScore(avg: number, count: number, priorMean = BAYES_PRIOR_MEAN, priorWeight = BAYES_PRIOR_WEIGHT): number {
  const n = Math.max(0, count);
  if (n === 0 || !Number.isFinite(avg)) return priorMean;
  return (n * avg + priorWeight * priorMean) / (n + priorWeight);
}

// ── Kısa ad (slug) ───────────────────────────────────────────────────

/** Sistem yollarıyla ya da sayfalarla karışabilecek ad yasaklıdır. */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  'api', 'admin', 'login', 'register', 'vitrin', 'platform', 'portal', 'i', 'help', 'yardim', 'settings', 'ayarlar',
  'null', 'undefined', 'www', 'static', 'assets', 'facets', 'showcase', 'public',
]);

export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Ada göre kısa ad üretir: Türkçe harfler dönüştürülür, geri kalan tire olur. "Öz Tabela & Reklam" → "oz-tabela-reklam". */
export function makeSlug(name: string): string {
  const base = foldTr(String(name ?? ''))
    .replace(/&/g, ' ve ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/g, '');
  return base.length >= 3 ? base : base ? `${base}-isletme` : 'isletme';
}

/** Çakışmada denenecek n. aday: ad, ad-2, ad-3 ... (uzunluk sınırı korunur). */
export function slugCandidate(base: string, n: number): string {
  if (n <= 1) return base;
  const suffix = `-${n}`;
  return `${base.slice(0, 60 - suffix.length).replace(/-+$/g, '')}${suffix}`;
}

/** Elle yazılan kısa ad geçerli mi? Hata iletisi ya da null. */
export function slugProblem(slug: string): string | null {
  if (slug.length < 3 || slug.length > 60) return 'Kısa ad 3-60 karakter olmalı.';
  if (!SLUG_PATTERN.test(slug)) return 'Kısa ad yalnız küçük harf (a-z), rakam ve tek tireden oluşabilir; tire ile başlayıp bitemez.';
  if (RESERVED_SLUGS.has(slug)) return 'Bu kısa ad ayrılmış; başka bir ad seçin.';
  return null;
}

// ── Çalışma saatleri ─────────────────────────────────────────────────

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Haftalık saatleri doğrular/normalleştirir: tam 7 gün; açıksa açılış < kapanış. Hata iletisi ya da null (geçerli). */
export function hoursProblem(input: unknown): string | null {
  if (!Array.isArray(input) || input.length !== 7) return 'Çalışma saatleri Pazartesi\'den Pazar\'a 7 gün olmalı.';
  for (let i = 0; i < 7; i++) {
    const d = input[i] as Partial<DayHours> | null;
    if (!d || typeof d !== 'object' || typeof d.closed !== 'boolean') return `${i + 1}. gün geçersiz.`;
    if (d.closed) continue;
    if (typeof d.open !== 'string' || typeof d.close !== 'string' || !HHMM.test(d.open) || !HHMM.test(d.close)) {
      return `${i + 1}. günün saatleri SS:DD biçiminde olmalı.`;
    }
    if (d.open >= d.close) return `${i + 1}. günün açılışı kapanıştan önce olmalı.`;
  }
  return null;
}

/** Yalnız bilinen alanları taşıyan temiz kopya (geçerli girdi varsayılır). */
export function cleanHours(input: DayHours[]): DayHours[] {
  return input.map((d) => (d.closed ? { closed: true } : { closed: false, open: d.open, close: d.close }));
}

// ── Yorum kuralları ──────────────────────────────────────────────────

export interface ReviewContext {
  /** Sistem ayarı: yorumlar açık mı. */
  platformReviewsOn: boolean;
  /** Hedef işletmenin profili herkese açık ve yorum alıyor mu. */
  targetAcceptsReviews: boolean;
  /** Yazar bir işletme ise: işletmenin `canReview` ayarı (müşteri hesabında true). */
  authorMayReview: boolean;
  /** Yazar kendi işletmesine/şubesine (aynı işletme grubuna) mi yazıyor. */
  selfReview: boolean;
  /** Yazarın kullanıcı hesabı kaç ms önce açıldı. */
  accountAgeMs: number;
  /** Son 24 saatte yazdığı yeni yorum sayısı. */
  reviewsLast24h: number;
  /** Bu yazarın bu işletmede zaten yorumu var (düzenleme) → günlük sınır ve yaş sınırı sayılmaz. */
  isEdit: boolean;
}

/**
 * Yorum yazma/düzenleme kuralları. İlk çiğneneni Türkçe iletiyle döner; hepsi uygunsa null. Düzenleme yeni yorum
 * olmadığından günlük sınıra ve hesap yaşı sınırına takılmaz (yine de kapalı ayarlar ve kendi işletmesi engeller).
 */
export function reviewDenial(c: ReviewContext): string | null {
  if (!c.platformReviewsOn) return 'Yorum özelliği şu an sistem tarafından kapalı.';
  if (c.selfReview) return 'Kendi işletmenize ya da şubenize yorum yapamazsınız.';
  if (!c.authorMayReview) return 'İşletmeniz başka işletmelere yorum yapmaya kapalı (Profil ve vitrin ayarı).';
  if (!c.targetAcceptsReviews) return 'Bu işletme yorum almıyor.';
  if (!c.isEdit) {
    if (c.accountAgeMs < MIN_ACCOUNT_AGE_MS) return 'Hesabınız çok yeni; yorum yazabilmek için hesabın açılışından 24 saat geçmeli.';
    if (c.reviewsLast24h >= DAILY_REVIEW_LIMIT) return `Günlük yorum sınırına (${DAILY_REVIEW_LIMIT}) ulaştınız; yarın tekrar deneyin.`;
  }
  return null;
}

/** Müşteri hesabı için yayında görünen ad: bireyselde "Ahmet Y.", kurumsalda firma unvanı. */
export function publicAuthorName(acc: { accountType: string; fullName: string; companyName?: string | null }): string {
  if (acc.accountType === 'corporate' && acc.companyName?.trim()) return acc.companyName.trim().slice(0, 160);
  const parts = acc.fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return (parts[0] ?? 'Müşteri').slice(0, 160);
  const last = parts[parts.length - 1];
  return `${parts.slice(0, -1).join(' ')} ${last.charAt(0).toLocaleUpperCase('tr-TR')}.`.slice(0, 160);
}
