/**
 * Değişiklik talebi türleri. Yeni bir tür eklemek: buraya ekleyin, bir uygulayıcı (applier) kaydedin
 * (ChangeRequestAppliers.register) ve talebi açan uca bağlayın.
 */
export const CHANGE_REQUEST_TYPES = {
  /** Yeni malzeme türü (kategori); iki katalog kipinde de. */
  catalog_category_create: 'Yeni malzeme türü',
  /** Malzeme türünün adını değiştirme; iki katalog kipinde de. */
  catalog_category_rename: 'Malzeme türü adı değişikliği',
  /** Malzeme türünü silme; iki katalog kipinde de. */
  catalog_category_delete: 'Malzeme türü silme',
  /** Ayrıntılı katalog: yeni ürün türü (marka/renk/ebat/kalınlık adları talebin parçasıdır). */
  catalog_template_create: 'Yeni ürün türü',
  /** Ayrıntılı katalog: ürün türünün özelliklerini (pasife alma ve yeniden açma dahil) düzenleme. */
  catalog_template_update: 'Ürün türü düzenleme',
  /** Ayrıntılı katalog: ürün türünü silme. */
  catalog_template_delete: 'Ürün türü silme',
  /** Ayrıntılı katalog: ürün türlerini birleştirme (kopyalar silinir). */
  catalog_template_merge: 'Ürün türü birleştirme',
  /** Ayrıntılı katalog: kopya malzeme/ürün türlerini toplu birleştirme (kopyalar silinir). */
  catalog_dedupe: 'Katalog kopya temizliği',
  /**
   * İşletmeler arası alımda alıcı tarafında kendiliğinden açılmak ZORUNDA kalan ürün türü (veri kaybı
   * olmasın diye açılır); sonradan onaylanır, reddedilirse pasife alınır (stok kalemleri durur).
   */
  catalog_template_review: 'Otomatik açılan ürün türü',
  /** İşletme adı ve kimlik/iletişim bilgileri (profil + belge başlığı). */
  business_info: 'İşletme bilgileri',
  /** İşletme logosu (yükleme ya da kaldırma). */
  business_logo: 'İşletme logosu',
} as const;

export type ChangeRequestType = keyof typeof CHANGE_REQUEST_TYPES;

export const CHANGE_REQUEST_TYPE_KEYS = Object.keys(CHANGE_REQUEST_TYPES) as ChangeRequestType[];

export function isChangeRequestType(v: unknown): v is ChangeRequestType {
  return typeof v === 'string' && v in CHANGE_REQUEST_TYPES;
}

/** Bekleyen talep varken aynı tür + konuda yeni talep gelirse ne olur? */
export type PendingStrategy =
  /** Önerilen alanlar eskisine eklenir/üzerine yazılır (işletme bilgisi). */
  | 'merge'
  /** Yenisi eskisinin yerini alır (logo). */
  | 'replace'
  /** Eskisi olduğu gibi döner (aynı katalog kaydı için ikinci talep açılmaz). */
  | 'keep';

/** Fark görünümünde bir satır. */
export interface ChangeRow {
  /** Bölüm + alan anahtarı ("profile.name"). */
  key: string;
  label: string;
  before: unknown;
  after: unknown;
}

/** İşletme bilgisi alanlarının arayüz adları (fark görünümü). */
export const BUSINESS_FIELD_LABELS: Record<string, string> = {
  'profile.name': 'İşletme adı',
  'profile.legalName': 'Ticari unvan',
  'profile.contactPerson': 'Yetkili kişi',
  'profile.phone': 'Telefon',
  'profile.email': 'E-posta',
  'profile.website': 'Web sitesi',
  'profile.province': 'İl',
  'profile.district': 'İlçe',
  'profile.addressLine': 'Adres',
  'profile.description': 'Açıklama',
  'document.businessName': 'Belgelerdeki ad',
  'document.businessAddress': 'Belgelerdeki adres',
  'document.businessPhone': 'Belgelerdeki telefon',
  'document.businessTaxNo': 'Vergi no',
};

/** Bir bölümün (profile/document) alan → değer sözlüğü. */
export type FieldMap = Record<string, unknown>;

/** İşletme bilgisi talebinin bölümlerini fark satırlarına açar. */
export function businessInfoRows(
  proposed: Record<string, unknown>,
  snapshot: Record<string, unknown>,
): ChangeRow[] {
  const rows: ChangeRow[] = [];
  for (const section of ['profile', 'document'] as const) {
    const p = (proposed[section] ?? {}) as FieldMap;
    const s = (snapshot[section] ?? {}) as FieldMap;
    for (const field of Object.keys(p)) {
      const key = `${section}.${field}`;
      rows.push({ key, label: BUSINESS_FIELD_LABELS[key] ?? key, before: s[field] ?? null, after: p[field] ?? null });
    }
  }
  return rows;
}

/** Boş metin ve null aynı sayılır (karşılaştırmada "" ile null farkı çakışma sayılmasın). */
export function sameValue(a: unknown, b: unknown): boolean {
  const n = (v: unknown) => (v === undefined || v === null || v === '' ? null : typeof v === 'string' ? v.trim() : v);
  return JSON.stringify(n(a)) === JSON.stringify(n(b));
}

/** İki bölümlü (profile/document) öneriyi birleştirir: yeni alanlar eskilerin üzerine yazılır. */
export function mergeSections(
  base: Record<string, unknown>,
  extra: Record<string, unknown>,
  keepExisting = false,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [section, fields] of Object.entries(extra)) {
    if (!fields || typeof fields !== 'object' || Array.isArray(fields)) {
      out[section] = fields;
      continue;
    }
    const prev = (out[section] ?? {}) as FieldMap;
    out[section] = keepExisting ? { ...(fields as FieldMap), ...prev } : { ...prev, ...(fields as FieldMap) };
  }
  return out;
}
