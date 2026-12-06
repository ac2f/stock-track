/**
 * İşletme (hesap) başına ticari limitler: alt işletme (şube), çalışan ve aynı anda açık cihaz.
 *
 * Değerin kaynağı sırasıyla: işletmeye özel değer (shops.limits, sistem sahibi yazar) → işletmenin paketi
 * (plans) → aşağıdaki DEFAULT_LIMITS. `null` = sınırsız.
 *
 * Tanımlar (docs/LISANSLAMA.md › Limitler):
 *  - "İşletme" = ana dükkân (parent_shop_id boş) ve ona bağlı şubeler; limitler bu grubun TOPLAMINA uygulanır.
 *  - branches  : ana dükkâna bağlı EK şube sayısı (ana dükkânın kendisi sayılmaz; bkz. COUNT_MAIN_SHOP_AS_BRANCH).
 *  - employees : gruptaki etkin hesaplar; hesap sahibi (ana dükkânın ilk yöneticisi) hariç. Birden çok şubede
 *                çalışan kişi bir kez sayılır.
 *  - devices   : grubun bütün kullanıcılarının (hesap sahibi dahil) etkin oturum (cihaz) sayısı. Yerel sunucu
 *                (replika) oturumları, Corel anahtarı/runner ve sistem sahibi sayılmaz.
 */
export const LIMIT_KEYS = ['branches', 'employees', 'devices'] as const;
export type LimitKey = (typeof LIMIT_KEYS)[number];

/** null = sınırsız. */
export type Limits = Record<LimitKey, number | null>;

/** Paketi olmayan (ya da tanımsız paketli) işletmenin limitleri. TEK YERDEN değiştirilir. */
export const DEFAULT_LIMITS: Readonly<Limits> = Object.freeze({ branches: 1, employees: 1, devices: 2 });

/**
 * "Alt işletme limiti" ana dükkânı da sayar mı? Hayır (false): "alt işletme" ana işletmenin altındaki EK
 * şubedir; ana işletmeyi saymak varsayılan 1 ile şube açmayı tümden kapatırdı ve limitin anlamı kalmazdı.
 * true yapılırsa kullanım = şube sayısı + 1 olur (ör. limit 1 → yalnız ana dükkân).
 */
export const COUNT_MAIN_SHOP_AS_BRANCH = false;

export const LIMIT_LABELS: Record<LimitKey, { label: string; unit: string }> = {
  branches: { label: 'Şube', unit: 'şube' },
  employees: { label: 'Çalışan', unit: 'çalışan hesabı' },
  devices: { label: 'Cihaz', unit: 'açık oturum (cihaz)' },
};

/** Üst sınır (DTO ve paket formu): saçma büyük değer yazılmasın. */
export const LIMIT_MAX = 100_000;

const isLimitValue = (v: unknown): v is number | null =>
  v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= LIMIT_MAX);

/**
 * İşletmeye özel değerler (shops.limits jsonb) — yalnız bilinen anahtarlar ve geçerli değerler.
 * Saklanan nesnede anahtar YOKSA paketten gelir; `null` ise o işletme için sınırsızdır.
 */
export function readOverride(stored: unknown): Partial<Limits> {
  const out: Partial<Limits> = {};
  if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
    for (const k of LIMIT_KEYS) {
      if (!(k in (stored as object))) continue;
      const v = (stored as Record<string, unknown>)[k];
      if (isLimitValue(v)) out[k] = v;
    }
  }
  return out;
}

/**
 * İşletmeye özel değer yaması: sayı → o değer, null → sınırsız, 'plan' → özel değeri kaldır (pakete dön).
 * Bilinmeyen anahtar ya da geçersiz değer atılır (DTO zaten reddeder).
 */
export function mergeOverride(stored: unknown, patch: unknown): Partial<Limits> {
  const base = readOverride(stored);
  if (patch && typeof patch === 'object' && !Array.isArray(patch)) {
    for (const k of LIMIT_KEYS) {
      if (!(k in (patch as object))) continue;
      const v = (patch as Record<string, unknown>)[k];
      if (v === 'plan') delete base[k];
      else if (isLimitValue(v)) base[k] = v;
    }
  }
  return base;
}

/** Paketin limitleri (eksik/geçersiz değer varsayılana düşer). */
export function planLimits(plan: Partial<Record<LimitKey, unknown>> | null | undefined): Limits {
  const out: Limits = { ...DEFAULT_LIMITS };
  if (!plan) return out;
  for (const k of LIMIT_KEYS) {
    const v = plan[k];
    if (isLimitValue(v)) out[k] = v;
  }
  return out;
}

/** Geçerli limitler: işletmeye özel değer > paket > varsayılan. */
export function resolveLimits(plan: Partial<Record<LimitKey, unknown>> | null | undefined, override: unknown): Limits {
  return { ...planLimits(plan), ...readOverride(override) };
}

/** `used` kullanılırken `add` tane daha eklenebilir mi? */
export function canAdd(limit: number | null, used: number, add = 1): boolean {
  return limit === null || used + add <= limit;
}

/** Kalan hak (sınırsız: null; aşılmışsa 0). */
export function remaining(limit: number | null, used: number): number | null {
  return limit === null ? null : Math.max(0, limit - used);
}

/** Mevcut kullanım limiti AŞIYOR mu? (Var olan kayıtlar silinmez; yalnız yenisi engellenir, Platform uyarır.) */
export function isOver(limit: number | null, used: number): boolean {
  return limit !== null && used > limit;
}

export type Usage = Record<LimitKey, number>;

export interface LimitSummary {
  limits: Limits;
  usage: Usage;
  remaining: Record<LimitKey, number | null>;
  /** Kullanımı limitin üstünde kalan alanlar (yükseltme öncesinden kalan fazlalık). */
  over: LimitKey[];
}

export function summarize(limits: Limits, usage: Usage): LimitSummary {
  return {
    limits,
    usage,
    remaining: {
      branches: remaining(limits.branches, usage.branches),
      employees: remaining(limits.employees, usage.employees),
      devices: remaining(limits.devices, usage.devices),
    },
    over: LIMIT_KEYS.filter((k) => isOver(limits[k], usage[k])),
  };
}

/** Sınır dolunca dönen Türkçe ileti. */
export function limitReachedMessage(key: LimitKey, limit: number, used: number): string {
  switch (key) {
    case 'branches':
      return `Şube limitiniz dolu (${used}/${limit}). Yeni şube açmak için paketinizi yükseltin ya da sistem yöneticisiyle iletişime geçin.`;
    case 'employees':
      return `Çalışan hesabı limitiniz dolu (${used}/${limit}). Yeni kişi eklemek için birini ekipten çıkarın, pasife alın ya da paketinizi yükseltin.`;
    case 'devices':
      return `Aynı anda açık cihaz limiti dolu (${used}/${limit}). Başka bir cihazdaki oturumu kapatıp yeniden deneyin.`;
  }
}

/** Ana dükkânla birlikte kullanım (COUNT_MAIN_SHOP_AS_BRANCH'e göre). */
export function branchUsage(childBranches: number): number {
  return childBranches + (COUNT_MAIN_SHOP_AS_BRANCH ? 1 : 0);
}
