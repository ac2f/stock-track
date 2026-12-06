import { ShopContext } from './shop-context';

/**
 * İşletmenin katalog kipi.
 *
 * - `simple` (öntanımlı): ürünün yalnız TÜRÜ kullanılır ve görünür ("Alüminyum Kompozit"); marka, renk,
 *   kalınlık gibi ayrıntılar girilmez, teklifte/satışta/belgede/stokta yazılmaz. Ebat yalnız alan (m²)
 *   hesabı için sorulur.
 * - `detailed`: ürün türleri ve bütün özellikler (eski davranış).
 *
 * Kip işletmeye aittir (kullanıcıya değil); yalnız işletme yöneticisi ve sistem sahibi değiştirir.
 * Kip değişince veri SİLİNMEZ: ayrıntılıya dönülünce her şey olduğu gibi görünür.
 */
export type CatalogMode = 'simple' | 'detailed';
export const CATALOG_MODES: CatalogMode[] = ['simple', 'detailed'];
export const DEFAULT_CATALOG_MODE: CatalogMode = 'simple';

/**
 * Bellekteki işletme → kip tablosu. Ad üreten kod (varlık `name` okuyucuları) eşzamanlıdır ve veritabanına
 * gidemez; kip açılışta bütün işletmeler için yüklenir, her istekte dükkân erişimi çözülürken ve kip
 * değişince güncellenir (yerel sunucuda eşitlemeyle gelen değişiklik de bir sonraki istekte görünür).
 */
const modes = new Map<string, CatalogMode>();

export function normalizeCatalogMode(v: unknown): CatalogMode {
  return v === 'detailed' ? 'detailed' : 'simple';
}

/** Kipi belleğe yazar; önceden bilinen kip DEĞİŞTİYSE `true` (önbellekteki adlar eskidi demektir). */
export function rememberCatalogMode(shopId: string, mode: unknown): boolean {
  const next = normalizeCatalogMode(mode);
  const prev = modes.get(shopId);
  modes.set(shopId, next);
  return prev !== undefined && prev !== next;
}

/** Bilinmeyen işletme ayrıntılı sayılır (bilgi gizlemektense gösterilir). */
export function catalogModeOf(shopId: string | undefined | null): CatalogMode {
  return (shopId && modes.get(shopId)) || 'detailed';
}

/** İçinde bulunulan dükkân basit kipte mi? (Dükkân bağlamı yoksa hayır.) */
export function isSimpleCatalog(): boolean {
  return catalogModeOf(ShopContext.shopId()) === 'simple';
}

/** Yalnız testler için. */
export function clearCatalogModes(): void {
  modes.clear();
}
