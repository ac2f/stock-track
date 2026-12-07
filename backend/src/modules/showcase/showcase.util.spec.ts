import {
  bayesScore,
  BAYES_PRIOR_MEAN,
  cleanHours,
  DAILY_REVIEW_LIMIT,
  hoursProblem,
  makeSlug,
  MIN_ACCOUNT_AGE_MS,
  publicAuthorName,
  ReviewContext,
  reviewDenial,
  slugCandidate,
  slugProblem,
} from './showcase.util';

describe('kısa ad (slug)', () => {
  it('Türkçe karakterleri dönüştürür, & işaretini "ve" yapar, fazla tireyi atar', () => {
    expect(makeSlug('Öz Tabela & Reklam')).toBe('oz-tabela-ve-reklam');
    expect(makeSlug('  ÇIĞLIK  Pleksi!!! ')).toBe('ciglik-pleksi');
    expect(makeSlug('İstanbul Işık Ltd. Şti.')).toBe('istanbul-isik-ltd-sti');
  });

  it('boş/çok kısa adlarda yedek üretir; çok uzun adı keser ve tireyle bitirmez', () => {
    expect(makeSlug('***')).toBe('isletme');
    expect(makeSlug('ab')).toBe('ab-isletme');
    const long = makeSlug('a'.repeat(30) + ' ' + 'b'.repeat(40));
    expect(long.length).toBeLessThanOrEqual(50);
    expect(long.endsWith('-')).toBe(false);
  });

  it('çakışmada ad-2, ad-3 ... denenir ve 60 karakteri aşmaz', () => {
    expect(slugCandidate('oz-tabela', 1)).toBe('oz-tabela');
    expect(slugCandidate('oz-tabela', 2)).toBe('oz-tabela-2');
    expect(slugCandidate('x'.repeat(60), 12).length).toBeLessThanOrEqual(60);
  });

  it('elle yazılan kısa ad: biçim, uzunluk ve ayrılmış adlar denetlenir', () => {
    expect(slugProblem('oz-tabela')).toBeNull();
    expect(slugProblem('ab')).toMatch(/3-60/);
    expect(slugProblem('Oz-Tabela')).toMatch(/küçük harf/);
    expect(slugProblem('-oz')).toMatch(/tire/);
    expect(slugProblem('oz--tabela')).toMatch(/tire/);
    expect(slugProblem('oz_tabela')).toMatch(/küçük harf/);
    expect(slugProblem('platform')).toMatch(/ayrılmış/);
    expect(slugProblem('facets')).toMatch(/ayrılmış/);
    expect(slugProblem('../etc')).not.toBeNull();
  });
});

describe('Bayes puanı', () => {
  it('yorumsuz işletme önsel ortalamaya eşittir', () => {
    expect(bayesScore(0, 0)).toBe(BAYES_PRIOR_MEAN);
  });

  it('tek 5 yıldızlı işletme, 40 yorumla 4.8 ortalamalı işletmenin üstüne çıkamaz', () => {
    expect(bayesScore(5, 1)).toBeLessThan(bayesScore(4.8, 40));
    expect(bayesScore(5, 1)).toBeLessThan(4);
  });

  it('yorum çoğaldıkça gerçek ortalamaya yaklaşır; sıralama tutarlıdır', () => {
    expect(bayesScore(5, 200)).toBeGreaterThan(4.9);
    expect(bayesScore(5, 3)).toBeGreaterThan(bayesScore(5, 1));
    expect(bayesScore(2, 100)).toBeLessThan(bayesScore(4, 100));
  });
});

describe('çalışma saatleri', () => {
  const week = (over: Partial<{ closed: boolean; open: string; close: string }> = {}) =>
    Array.from({ length: 7 }, () => ({ closed: false, open: '09:00', close: '18:00', ...over }));

  it('geçerli hafta kabul edilir; kapalı gün saat istemez', () => {
    expect(hoursProblem(week())).toBeNull();
    const w = week();
    w[6] = { closed: true } as never;
    expect(hoursProblem(w)).toBeNull();
  });

  it('7 gün değilse, biçim bozuksa, açılış kapanıştan sonraysa reddedilir', () => {
    expect(hoursProblem([])).toMatch(/7 gün/);
    expect(hoursProblem('x')).toMatch(/7 gün/);
    expect(hoursProblem(week({ open: '9:00' }))).toMatch(/SS:DD/);
    expect(hoursProblem(week({ open: '25:00' }))).toMatch(/SS:DD/);
    expect(hoursProblem(week({ open: '18:00', close: '09:00' }))).toMatch(/önce/);
    expect(hoursProblem([...week().slice(0, 6), null])).toMatch(/geçersiz/);
  });

  it('temizleme yalnız bilinen alanları bırakır', () => {
    expect(cleanHours([{ closed: true, open: '09:00' }, { closed: false, open: '09:00', close: '10:00', x: 1 } as never])).toEqual([
      { closed: true },
      { closed: false, open: '09:00', close: '10:00' },
    ]);
  });
});

describe('yorum kuralları (reviewDenial)', () => {
  const ok: ReviewContext = {
    platformReviewsOn: true,
    targetAcceptsReviews: true,
    authorMayReview: true,
    selfReview: false,
    accountAgeMs: MIN_ACCOUNT_AGE_MS + 1000,
    reviewsLast24h: 0,
    isEdit: false,
  };

  it('her şey uygunsa yorum yazılabilir', () => {
    expect(reviewDenial(ok)).toBeNull();
  });

  it('sistem ayarı kapalıysa yorum yazılamaz (düzenleme de)', () => {
    expect(reviewDenial({ ...ok, platformReviewsOn: false })).toMatch(/sistem tarafından kapalı/);
    expect(reviewDenial({ ...ok, platformReviewsOn: false, isEdit: true })).toMatch(/kapalı/);
  });

  it('kendi işletmesine/şubesine yorum yok (düzenleme dahil)', () => {
    expect(reviewDenial({ ...ok, selfReview: true })).toMatch(/Kendi işletmenize/);
    expect(reviewDenial({ ...ok, selfReview: true, isEdit: true })).toMatch(/Kendi işletmenize/);
  });

  it('yorum yapmaya kapalı işletme ve yorum almayan işletme', () => {
    expect(reviewDenial({ ...ok, authorMayReview: false })).toMatch(/kapalı/);
    expect(reviewDenial({ ...ok, targetAcceptsReviews: false })).toMatch(/yorum almıyor/);
  });

  it('24 saatten yeni hesap yazamaz; tam sınırda yazabilir', () => {
    expect(reviewDenial({ ...ok, accountAgeMs: MIN_ACCOUNT_AGE_MS - 1 })).toMatch(/24 saat/);
    expect(reviewDenial({ ...ok, accountAgeMs: MIN_ACCOUNT_AGE_MS })).toBeNull();
  });

  it('günlük yeni yorum sınırı; düzenleme sınıra ve hesap yaşına takılmaz', () => {
    expect(reviewDenial({ ...ok, reviewsLast24h: DAILY_REVIEW_LIMIT })).toMatch(/Günlük/);
    expect(reviewDenial({ ...ok, reviewsLast24h: DAILY_REVIEW_LIMIT - 1 })).toBeNull();
    expect(reviewDenial({ ...ok, reviewsLast24h: 99, accountAgeMs: 0, isEdit: true })).toBeNull();
  });
});

describe('yazar adı', () => {
  it('bireysel hesapta soyadı kısaltır, kurumsalda unvanı gösterir', () => {
    expect(publicAuthorName({ accountType: 'individual', fullName: 'Ahmet Yılmaz' })).toBe('Ahmet Y.');
    expect(publicAuthorName({ accountType: 'individual', fullName: 'Ayşe Nur İpek' })).toBe('Ayşe Nur İ.');
    expect(publicAuthorName({ accountType: 'individual', fullName: 'Mehmet' })).toBe('Mehmet');
    expect(publicAuthorName({ accountType: 'corporate', fullName: 'Ali Veli', companyName: 'Veli Reklam Ltd.' })).toBe('Veli Reklam Ltd.');
    expect(publicAuthorName({ accountType: 'corporate', fullName: 'Ali Veli', companyName: ' ' })).toBe('Ali V.');
  });
});
