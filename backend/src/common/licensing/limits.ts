/**
 * İşletme (hesap) başına ticari limitler: alt işletme (şube), çalışan, aynı anda açık cihaz ve kullanım
 * limitleri (stok kalemi, bekleyen teklif, cari müşteri).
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
 *  - stockItems    : aktif stok kalemi = `material_plates` satırı (silinmemiş ve is_active). Tabakada her fiziksel
 *                    tabaka ayrı kalemdir. SQL tanımı: usage-sql.ts (tek yer).
 *  - pendingQuotes : bekleyen teklif = durumu taslak ya da gönderildi olan VE süresi (valid_until) geçmemiş teklif
 *                    (kabul/ret/dönüşmüş/süresi geçmiş sayılmaz). usage-sql.ts.
 *  - customers     : aktif cari müşteri = silinmemiş, pasif olmayan, anonimleştirilmemiş cari. usage-sql.ts.
 *  - notificationsPerDay : müşteriye giden iş durumu bildirimi (e-posta/WhatsApp) sayısı / gün (işletme saat diliminde
 *                    gün; bekleyen + yeniden denenen + gönderilen sayılır, atlananlar sayılmaz). Paket kolonu yoktur:
 *                    varsayılan 200; Platform > işletme limitlerinden işletmeye özel değer verilir.
 *  - priceStrategies : fiyat stratejisi sayısı (silinmemiş; grup toplamı). Sistem sahibi muaf değildir. usage-sql.ts.
 *  - showcaseFeatured : vitrinde aynı anda öne çıkarılabilen öğe. Diğerlerinin tersine grup toplamına DEĞİL, ŞUBE
 *                    BAŞINA uygulanır (her dükkân/şube kendi hakkını kullanır); kullanım = gruptaki dükkânlar
 *                    arasında en çok öne çıkarılanın sayısı. usage-sql.ts.
 */
export const LIMIT_KEYS = [
  'branches',
  'employees',
  'devices',
  'stockItems',
  'pendingQuotes',
  'customers',
  'showcaseFeatured',
  'notificationsPerDay',
  'priceStrategies',
] as const;
export type LimitKey = (typeof LIMIT_KEYS)[number];

/** null = sınırsız. */
export type Limits = Record<LimitKey, number | null>;

/** Paketi olmayan (ya da tanımsız paketli) işletmenin limitleri. TEK YERDEN değiştirilir. */
export const DEFAULT_LIMITS: Readonly<Limits> = Object.freeze({
  branches: 1,
  employees: 1,
  devices: 2,
  stockItems: 50,
  pendingQuotes: 2,
  customers: 50,
  showcaseFeatured: 1,
  notificationsPerDay: 200,
  priceStrategies: 1,
});

/** Dolunca YENİ eklemesi engellenen kullanım limitleri (mevcut kayıtlara dokunulmaz) ve kancadaki adları. */
export const USAGE_KINDS = ['stock', 'customer', 'quote'] as const;
export type UsageKind = (typeof USAGE_KINDS)[number];
export const USAGE_KIND_KEY: Record<UsageKind, LimitKey> = {
  stock: 'stockItems',
  customer: 'customers',
  quote: 'pendingQuotes',
};
/** Makinenin okuyacağı 409 kodları. */
export const USAGE_KIND_CODE: Record<UsageKind, string> = {
  stock: 'STOCK_LIMIT',
  customer: 'CUSTOMER_LIMIT',
  quote: 'QUOTE_LIMIT',
};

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
  stockItems: { label: 'Stok kalemi', unit: 'aktif stok kalemi' },
  pendingQuotes: { label: 'Bekleyen teklif', unit: 'bekleyen teklif' },
  customers: { label: 'Cari müşteri', unit: 'aktif cari müşteri' },
  showcaseFeatured: { label: 'Vitrin öne çıkarma', unit: 'öne çıkarılan öğe (şube başına)' },
  notificationsPerDay: { label: 'Günlük bildirim', unit: 'müşteri bildirimi / gün' },
  priceStrategies: { label: 'Fiyat stratejisi', unit: 'fiyat stratejisi' },
};

/**
 * Eski imzalı lisans anahtarlarında bulunmayan (sonradan eklenen) limit anahtarları: yükte yoksa geçerli sayılır
 * (işletmenin paketinden gelir). Yeni anahtar eklenince eski lisanslar bozulmasın.
 */
export const OPTIONAL_LICENSE_LIMIT_KEYS: readonly LimitKey[] = ['showcaseFeatured', 'notificationsPerDay', 'priceStrategies'];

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
    remaining: Object.fromEntries(LIMIT_KEYS.map((k) => [k, remaining(limits[k], usage[k])])) as Record<
      LimitKey,
      number | null
    >,
    over: LIMIT_KEYS.filter((k) => isOver(limits[k], usage[k])),
  };
}

/** Sınır dolunca dönen Türkçe ileti. */
export function limitReachedMessage(key: LimitKey, limit: number, used: number, add = 1): string {
  const adding = add > 1 ? ` ${add} kayıt eklenmek isteniyor;` : '';
  switch (key) {
    case 'branches':
      return `Şube limitiniz dolu (${used}/${limit}). Yeni şube açmak için paketinizi yükseltin ya da sistem yöneticisiyle iletişime geçin.`;
    case 'employees':
      return `Çalışan hesabı limitiniz dolu (${used}/${limit}). Yeni kişi eklemek için birini ekipten çıkarın, pasife alın ya da paketinizi yükseltin.`;
    case 'devices':
      return `Aynı anda açık cihaz limiti dolu (${used}/${limit}). Başka bir cihazdaki oturumu kapatıp yeniden deneyin.`;
    case 'stockItems':
      return `Stok kalemi limitiniz dolu (${used}/${limit});${adding} yeni stok kalemi eklenemiyor. Kullanmadığınız kalemleri silin ya da paketinizi yükseltmek için sistem yöneticisiyle iletişime geçin. Mevcut stokunuz etkilenmez.`;
    case 'pendingQuotes':
      return `Bekleyen teklif limitiniz dolu (${used}/${limit});${adding} yeni teklif açılamıyor. Bekleyen tekliflerden birini kabul/ret/iptal edin ya da paketinizi yükseltmek için sistem yöneticisiyle iletişime geçin.`;
    case 'notificationsPerDay':
      return `Günlük müşteri bildirimi sınırınız doldu (${used}/${limit}); kalan bildirimler yarın gönderilir ya da atlanır. Sınırı artırmak için sistem yöneticisiyle iletişime geçin.`;
    case 'customers':
      return `Cari müşteri limitiniz dolu (${used}/${limit});${adding} yeni cari eklenemiyor. Kullanmadığınız carileri silin (hareketi olanın kişisel bilgileri silinir, tutarları kalır) ya da paketinizi yükseltmek için sistem yöneticisiyle iletişime geçin. Mevcut carileriniz etkilenmez.`;
    case 'priceStrategies':
      return `Fiyat stratejisi sınırınız dolu (${used}/${limit}); yeni strateji oluşturulamıyor ve kopya alınamıyor. Kullanmadığınız birini silin ya da sınırı artırmak için sistem yöneticisiyle iletişime geçin. Var olan stratejileriniz çalışmaya devam eder.`;
    case 'showcaseFeatured':
      return `Bu şube için vitrinde öne çıkarma hakkınız dolu (${used}/${limit}). Yeni bir öğeyi öne çıkarmak için mevcut olanı kaldırın ya da paketinizi yükseltmek için sistem yöneticisiyle iletişime geçin.`;
  }
}

/** Ana dükkânla birlikte kullanım (COUNT_MAIN_SHOP_AS_BRANCH'e göre). */
export function branchUsage(childBranches: number): number {
  return childBranches + (COUNT_MAIN_SHOP_AS_BRANCH ? 1 : 0);
}
