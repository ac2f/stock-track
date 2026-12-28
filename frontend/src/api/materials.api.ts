import { api } from './client';
import type { ChangeRequest } from './changeRequests.api';
import type {
  MaterialBrand,
  MeasurementType,
  MaterialCategory,
  MaterialColor,
  MaterialSize,
  MaterialTemplate,
  MaterialThickness,
  Paginated,
  Plate,
  PlateStockLevel,
  PriceComparison,
} from '../types';

export interface PlateFilters {
  search?: string;
  categoryId?: string;
  brand?: string;
  color?: string;
  /** Kalınlık (mm). */
  thicknessMm?: number;
  /** Standart tabaka ebadı (katalog kaydı). */
  sizeId?: string;
  /** Renk kaydı (ad + kod). */
  colorId?: string;
  inStock?: boolean;
  ownerCustomerId?: string;
  excludeOwnerCustomerId?: string; // alıcının kendi malzemelerini hariç tut
  owner?: 'business' | 'customer';
  from?: string; // stoğa giriş (added_at) tarihi aralığı (YYYY-MM-DD)
  to?: string;
  page?: number;
  limit?: number;
}

/** Malzeme türleri (kategoriler) — dropdown + yönetim ekranı için. */
export async function fetchMaterialCategories(): Promise<MaterialCategory[]> {
  const { data } = await api.get<MaterialCategory[]>('/material-categories');
  return data;
}

export interface MaterialCategoryInput {
  name: string;
  /** Boşsa sunucu addan benzersiz bir kod üretir (boş metin gönderilmez). */
  code?: string;
  defaultMeasurementType?: MaterialCategory['defaultMeasurementType'];
  isActive?: boolean;
}

export async function createMaterialCategory(
  input: MaterialCategoryInput,
): Promise<MaterialCategory> {
  const { data } = await api.post<MaterialCategory>('/material-categories', input);
  return data;
}

export async function updateMaterialCategory(
  id: string,
  input: Partial<MaterialCategoryInput>,
): Promise<MaterialCategory> {
  const { data } = await api.patch<MaterialCategory>(
    `/material-categories/${id}`,
    input,
  );
  return data;
}

export async function deleteMaterialCategory(id: string): Promise<void> {
  await api.delete(`/material-categories/${id}`);
}

/** Kategori bazlı katalog: markalar. */
export async function fetchMaterialBrands(
  categoryId?: string,
): Promise<MaterialBrand[]> {
  const { data } = await api.get<MaterialBrand[]>('/material-brands', {
    params: categoryId ? { categoryId } : undefined,
  });
  return data;
}

export interface MaterialBrandInput {
  name: string;
  categoryId: string;
  isActive?: boolean;
}

export async function createMaterialBrand(
  input: MaterialBrandInput,
): Promise<MaterialBrand> {
  const { data } = await api.post<MaterialBrand>('/material-brands', input);
  return data;
}

export async function updateMaterialBrand(
  id: string,
  input: Partial<MaterialBrandInput>,
): Promise<MaterialBrand> {
  const { data } = await api.patch<MaterialBrand>(`/material-brands/${id}`, input);
  return data;
}

export async function deleteMaterialBrand(id: string): Promise<void> {
  await api.delete(`/material-brands/${id}`);
}

/** Kategori bazlı katalog: renkler (renk kodu birlikte tutulur). */
export async function fetchMaterialColors(
  categoryId?: string,
): Promise<MaterialColor[]> {
  const { data } = await api.get<MaterialColor[]>('/material-colors', {
    params: categoryId ? { categoryId } : undefined,
  });
  return data;
}

export interface MaterialColorInput {
  name: string;
  code?: string;
  categoryId: string;
  /** Rengin markası; boş/null = bütün markalarda geçerli. */
  brandId?: string | null;
  isActive?: boolean;
}

export async function createMaterialColor(
  input: MaterialColorInput,
): Promise<MaterialColor> {
  const { data } = await api.post<MaterialColor>('/material-colors', input);
  return data;
}

export async function updateMaterialColor(
  id: string,
  input: Partial<MaterialColorInput>,
): Promise<MaterialColor> {
  const { data } = await api.patch<MaterialColor>(`/material-colors/${id}`, input);
  return data;
}

export async function deleteMaterialColor(id: string): Promise<void> {
  await api.delete(`/material-colors/${id}`);
}

/** Kategori bazlı katalog: ebatlar. */
export async function fetchMaterialSizes(
  categoryId?: string,
): Promise<MaterialSize[]> {
  const { data } = await api.get<MaterialSize[]>('/material-sizes', {
    params: categoryId ? { categoryId } : undefined,
  });
  return data;
}

export interface MaterialSizeInput {
  widthMm: number;
  heightMm: number;
  categoryId: string;
  isActive?: boolean;
}

export async function createMaterialSize(
  input: MaterialSizeInput,
): Promise<MaterialSize> {
  const { data } = await api.post<MaterialSize>('/material-sizes', input);
  return data;
}

export async function updateMaterialSize(
  id: string,
  input: Partial<MaterialSizeInput>,
): Promise<MaterialSize> {
  const { data } = await api.patch<MaterialSize>(`/material-sizes/${id}`, input);
  return data;
}

export async function deleteMaterialSize(id: string): Promise<void> {
  await api.delete(`/material-sizes/${id}`);
}

/** Kategori bazlı katalog: kalınlıklar. */
export async function fetchMaterialThicknesses(
  categoryId?: string,
): Promise<MaterialThickness[]> {
  const { data } = await api.get<MaterialThickness[]>('/material-thicknesses', {
    params: categoryId ? { categoryId } : undefined,
  });
  return data;
}

export interface MaterialThicknessInput {
  valueMm: number;
  categoryId: string;
  isActive?: boolean;
}

export async function createMaterialThickness(
  input: MaterialThicknessInput,
): Promise<MaterialThickness> {
  const { data } = await api.post<MaterialThickness>('/material-thicknesses', input);
  return data;
}

export async function updateMaterialThickness(
  id: string,
  input: Partial<MaterialThicknessInput>,
): Promise<MaterialThickness> {
  const { data } = await api.patch<MaterialThickness>(
    `/material-thicknesses/${id}`,
    input,
  );
  return data;
}

export async function deleteMaterialThickness(id: string): Promise<void> {
  await api.delete(`/material-thicknesses/${id}`);
}

export interface MaterialTemplateFilters {
  categoryId?: string;
  search?: string;
}

/** Ürün türleri (şablonlar) — stok kalemi eklerken seçilir. */
export async function fetchMaterialTemplates(
  filters?: MaterialTemplateFilters,
): Promise<MaterialTemplate[]> {
  const { data } = await api.get<MaterialTemplate[]>('/material-templates', {
    params: filters,
  });
  return data;
}

export interface MaterialTemplateInput {
  /** Gönderilmez: ad sunucuda özelliklerden üretilir (formda yalnız önizlenir). */
  name?: string;
  categoryId: string;
  measurementType?: MaterialTemplate['measurementType'];
  // null → varsayılanı temizle (undefined "değiştirme" demektir; axios undefined'ı düşürür).
  defaultBrandId?: string | null;
  defaultColorId?: string | null;
  defaultSizeId?: string | null;
  defaultThicknessId?: string | null;
  defaultVariant?: string;
  defaultAttributes?: Record<string, unknown>;
  description?: string;
  isActive?: boolean;
}

export async function createMaterialTemplate(
  input: MaterialTemplateInput,
): Promise<MaterialTemplate> {
  const { name: _name, ...body } = input;
  const { data } = await api.post<MaterialTemplate>('/material-templates', body);
  return data;
}

export async function updateMaterialTemplate(
  id: string,
  input: Partial<MaterialTemplateInput>,
): Promise<MaterialTemplate> {
  const { name: _name, ...body } = input;
  const { data } = await api.patch<MaterialTemplate>(`/material-templates/${id}`, body);
  return data;
}

export async function deleteMaterialTemplate(id: string): Promise<void> {
  await api.delete(`/material-templates/${id}`);
}

/** Kopya ürün türlerini bu türe birleştirir; stok kalemleri taşınır, silinmez. */
export async function mergeMaterialTemplates(
  keepId: string,
  sourceIds: string[],
): Promise<{ merged: number; template: MaterialTemplate }> {
  const { data } = await api.post<{ merged: number; template: MaterialTemplate }>(
    `/material-templates/${keepId}/merge`,
    { sourceIds },
  );
  return data;
}

export interface CreatePlateInput {
  /** Toplu eklemede boş bırakılabilir; katalog adlarından çözülür/oluşturulur. */
  templateId?: string;
  measurementType?: Plate['measurementType'];
  name?: string;
  sku?: string;
  variant?: string;
  // Bu fiziksel parçanın kalan (kesilmiş) ebadı; verilmezse standart tabaka ebadı.
  widthMm?: number;
  heightMm?: number;
  // Konsinye sahibi (müşteri); boşsa stok işletmeye aittir.
  ownerCustomerId?: string;
  addedAt?: string; // edinme tarihi (YYYY-MM-DD); boşsa bugün
  processedAt?: string; // işlenme tarihi (YYYY-MM-DD)
  attributes?: Record<string, unknown>;
  quantityInStock?: number;
  warehouseId?: string;
  /** Düşük stok uyarı seviyesi: stok bu miktara inince rozet sarılaşır. */
  reorderLevel?: number;
  /** Perakende (liste) birim fiyatı — satış fiyatı bundan türetilir. */
  retailPrice?: number;
  /** Perakende fiyatın para birimi (varsayılan TRY). */
  retailCurrency?: string;
  /** Bu malzemeye özel kâr yüzdesi; boşsa ayarlardaki genel oran. */
  markupPercent?: number;
}

export async function createPlate(input: CreatePlateInput): Promise<Plate> {
  const { data } = await api.post<Plate>('/plates', input);
  return data;
}

/** Plaka düzenleme (kalan ebat, tarihler, ad, stok kodu, varyant). */
export type UpdatePlateInput = Partial<
  Pick<
    CreatePlateInput,
    | 'name'
    | 'sku'
    | 'widthMm'
  >
> & { heightMm?: number | null; /** null: uyarı seviyesi kaldırılır. */ reorderLevel?: number | null; variant?: string | null; addedAt?: string | null; processedAt?: string | null };

/** Toplu işlemde kalem başına "Güncellendi / hata" bildirimi çıkmasın: özet tek bildirimdir. */
export interface QuietOption {
  silent?: boolean;
}

export async function updatePlate(
  id: string,
  input: UpdatePlateInput,
  opt: QuietOption = {},
): Promise<Plate> {
  const { data } = await api.patch<Plate>(`/plates/${id}`, input, { silent: opt.silent });
  return data;
}

/** Bir plakanın depo/sahip bazlı stok seviyeleri (konsinye dahil). */
export async function fetchPlateStockLevels(
  plateId: string,
): Promise<PlateStockLevel[]> {
  const { data } = await api.get<PlateStockLevel[]>(
    `/plates/${plateId}/stock-levels`,
  );
  return data;
}

export interface TransferOwnershipInput {
  // Boş ise o taraf işletmedir (işletme↔müşteri, müşteri↔müşteri).
  fromOwnerCustomerId?: string;
  toOwnerCustomerId?: string;
  warehouseId?: string;
  quantity?: number;
}

/** Stok sahipliğini taraflar arasında serbestçe aktarır. */
export async function transferPlateOwnership(
  plateId: string,
  input: TransferOwnershipInput,
  opt: QuietOption = {},
): Promise<unknown> {
  const { data } = await api.post(
    `/plates/${plateId}/transfer-ownership`,
    input,
    { silent: opt.silent },
  );
  return data;
}

/** "Tamamını sat" / stoktan tamamen çıkar (soft-delete). */
export async function depletePlate(plate: Pick<Plate, 'id' | 'quantityInStock' | 'ownerCustomers'>, opt: QuietOption = {}): Promise<unknown> {
  const { data } = await api.post(`/plates/${plate.id}/deplete`, {
    // Ekranda görülen: bu arada mal eklendiyse sunucu çıkarmaz (409).
    expectedQuantity: Number(plate.quantityInStock),
    seenOwnerIds: (plate.ownerCustomers ?? []).map((c) => c.id),
  }, { silent: opt.silent });
  return data;
}

/** Gelişmiş filtreleme ile plaka listesi. */
/** Tek stok kalemi (bağlantıyla gelinen formlarda ön seçim için). */
export async function fetchPlate(id: string): Promise<Plate> {
  const { data } = await api.get<Plate>(`/plates/${id}`);
  return data;
}

export async function fetchPlates(
  filters: PlateFilters,
): Promise<Paginated<Plate>> {
  const { data } = await api.get<Paginated<Plate>>('/plates', {
    params: filters,
  });
  return data;
}

/** Tedarikçi fiyat karşılaştırması (en ucuz + en güncel). */
export async function comparePrices(
  plateId: string,
  unit = 'per_plate',
): Promise<PriceComparison> {
  const { data } = await api.get<PriceComparison>(
    `/plates/${plateId}/prices/compare`,
    { params: { unit } },
  );
  return data;
}

// ── Tedarikçi fiyatları (plaka bazlı) yönetimi ──
export type SupplierPriceUnit = 'per_plate' | 'per_m2' | 'per_meter' | 'per_kg';

export interface SupplierPriceRow {
  id: string;
  supplierId: string;
  supplier?: { name: string };
  price: number;
  currency: string;
  unit: SupplierPriceUnit;
  priceUpdatedAt: string;
  note?: string | null;
}

export async function fetchPlatePrices(
  plateId: string,
): Promise<SupplierPriceRow[]> {
  const { data } = await api.get<SupplierPriceRow[]>(`/plates/${plateId}/prices`);
  return data;
}

export interface UpsertSupplierPriceInput {
  supplierId: string;
  price: number;
  currency?: string;
  unit?: SupplierPriceUnit;
  note?: string;
}

/** Tedarikçinin bu plaka için fiyatını ekler/günceller (plaka+tedarikçi+birim tekil). */
export async function upsertPlatePrice(
  plateId: string,
  input: UpsertSupplierPriceInput,
): Promise<SupplierPriceRow> {
  const { data } = await api.put<SupplierPriceRow>(
    `/plates/${plateId}/prices`,
    input,
  );
  return data;
}

export async function deletePlatePrice(
  plateId: string,
  priceId: string,
): Promise<void> {
  await api.delete(`/plates/${plateId}/prices/${priceId}`);
}

// ── Satış fiyatlandırması ────────────────────────────────────────────────
/** Bir malzemenin satış fiyatı önerisi ve piyasa karşılaştırması. */
export interface PlatePricing {
  plateId: string;
  unit: MeasurementType;
  /** Perakende (liste) birim fiyatı — GİRİLDİĞİ para biriminde. */
  retailPrice: number | null;
  /** Perakende fiyatın para birimi (TRY / USD / EUR). */
  retailCurrency: string;
  /** Perakende fiyatın baz para birimindeki karşılığı (kur yoksa null). */
  retailPriceBase: number | null;
  /**
   * Önerinin dayandığı fiyat: kalemin kendi perakende fiyatı ('plate'),
   * fiyat çatısı ('rule') ya da hiçbiri (fiyat elle girilir).
   */
  priceSource: 'plate' | 'rule' | null;
  /** Kâr eklenmeden önceki birim fiyat (baz para biriminde). */
  basePrice: number | null;
  /** Kaleme uyan en özel fiyat çatısı (kalem fiyatı öncelikli olsa da). */
  rule: PricingRuleRef | null;
  /** Sistemin baz para birimi — öneri ve piyasa bu birimdedir. */
  baseCurrency: string;
  /** Uygulanan kâr yüzdesi (plakaya özel varsa o, yoksa genel ayar). */
  markupPercent: number;
  /** Kâr eklenmiş önerilen satış birim fiyatı. */
  suggestedUnitPrice: number | null;
  /** Malzemecilerin en ucuzu — aynı ölçü birimine çevrilmiş. */
  marketCheapest: number | null;
  marketAverage: number | null;
  /** Piyasadan ne kadar uygunuz (%); pahalıysak null. */
  discountPercent: number | null;
  /** Konsinye satışta varsayılan komisyon yüzdesi. */
  commissionPercent: number;
  /** Satın almalardan alış maliyeti (alış kaydı yoksa null). */
  cost: PlateCost | null;
  /** Önerilen fiyatta alışa göre kâr yüzdesi. */
  marginPercent: number | null;
}

/** Bir malzemenin alış maliyeti (son satın alma). */
export interface PlateCost {
  plateId: string;
  /** Ölçü birimi başına maliyet (baz para biriminde): m² / metre / adet / kg. */
  unitCost: number | null;
  unit: MeasurementType;
  /** Satın almadaki birim fiyat (tabaka / metre / adet başına). */
  purchaseUnitPrice: number;
  currency: string;
  purchaseDate: string;
  supplierName: string | null;
  /** 'plate': kalemin kendi alışı; 'template': aynı ürün türünün son alışı. */
  source: 'plate' | 'template';
}

/** Birden çok kalemin alış maliyeti (teklif kartında kâr için). */
export async function fetchPlateCosts(ids: string[]): Promise<Record<string, PlateCost>> {
  if (!ids.length) return {};
  const { data } = await api.get<Record<string, PlateCost>>('/plates/costs', {
    params: { ids: ids.join(',') },
  });
  return data;
}

/** Kaleme uyan fiyat çatısı ve referans fiyatı. */
export interface PricingRuleRef {
  id: string;
  /** "Pleksi · 2.8 mm · Beyaz" */
  label: string;
  supplierId: string | null;
  /** Referans malzemeci; boşsa işletmenin liste fiyatı. */
  supplierName: string | null;
  /** Girildiği para biriminde ve çatının biriminde. */
  price: number;
  currency: string;
  unit: SupplierPriceUnit;
  /** Referans seçilmemiş, en ucuzu alındı. */
  autoPicked: boolean;
  priceUpdatedAt: string;
  /** Kalemin ölçü birimine ve baz para birimine çevrilmiş hali. */
  unitPriceBase: number | null;
  markupPercent: number | null;
}

/** Stoksuz teklif kalemi: ürün türünden fiyat önerisi (uyan en özel çatı ya da seçilen `ruleId`). */
export async function fetchTemplatePricing(templateId: string, ruleId?: string): Promise<PlatePricing> {
  const { data } = await api.get<PlatePricing>(`/plates/pricing/template/${templateId}`, {
    params: ruleId ? { ruleId } : undefined,
  });
  return data;
}

export async function fetchPlatePricing(plateId: string): Promise<PlatePricing> {
  const { data } = await api.get<PlatePricing>(`/plates/${plateId}/pricing`);
  return data;
}

/**
 * Birden çok kalemin fiyat önerisi tek istekte (en çok 100 kimlik):
 * seçici listesi satır başına ayrı istek atmaz.
 */
export async function fetchPlatesPricing(ids: string[]): Promise<Record<string, PlatePricing>> {
  if (!ids.length) return {};
  const { data } = await api.get<Record<string, PlatePricing>>('/plates/pricing', {
    params: { ids: ids.slice(0, 100).join(',') },
  });
  return data;
}

/** Dükkânda şu an stoğu olan konsinye sahipleri (stok listesindeki sahip süzgeci). */
export async function fetchPlateOwners(): Promise<{ id: string; name: string }[]> {
  const { data } = await api.get<{ id: string; name: string }[]>('/plates/owners');
  return data;
}

/** Perakende fiyatın girilebileceği para birimleri. */
export const RETAIL_CURRENCIES = ['TRY', 'USD', 'EUR'] as const;
export type RetailCurrency = (typeof RETAIL_CURRENCIES)[number];

export interface SetRetailPriceInput {
  retailPrice: number;
  currency?: RetailCurrency;
  markupPercent?: number;
}

/** Perakende fiyatı girer/günceller; güncel fiyatlandırmayı döner. */
export async function setPlateRetailPrice(
  plateId: string,
  input: SetRetailPriceInput,
  opt: QuietOption = {},
): Promise<PlatePricing> {
  const { data } = await api.put<PlatePricing>(
    `/plates/${plateId}/retail-price`,
    input,
    { silent: opt.silent },
  );
  return data;
}

/** Kalemin kendi fiyatını kaldırır; öneri (varsa) fiyat çatısından gelir. */
export async function clearPlateRetailPrice(
  plateId: string,
  opt: QuietOption = {},
): Promise<PlatePricing> {
  const { data } = await api.delete<PlatePricing>(`/plates/${plateId}/retail-price`, {
    silent: opt.silent,
  });
  return data;
}

/** Aynı türdeki (marka/renk farklı) fiyatı tanımlı malzemeler. */
export interface RetailPriceSuggestion {
  plateId: string;
  name: string;
  brand: string | null;
  color: string | null;
  thicknessMm: number | null;
  retailPrice: number;
  retailCurrency: string;
  retailPriceBase: number | null;
  /** Bu malzemeyle aynı kalınlıkta mı (en yakın eşleşme). */
  sameThickness: boolean;
}

export async function fetchRetailSuggestions(
  plateId: string,
): Promise<RetailPriceSuggestion[]> {
  const { data } = await api.get<RetailPriceSuggestion[]>(
    `/plates/${plateId}/retail-suggestions`,
  );
  return data;
}

// ── Toplu stok girişi ────────────────────────────────────────────────────
/**
 * Toplu eklemede tek kalem. Katalog kayıtları ADLA verilebilir; karşılığı
 * yoksa sunucu tarafında kendiliğinden açılır.
 */
export interface BatchPlateItem extends CreatePlateInput {
  categoryName?: string;
  templateName?: string;
  brandName?: string;
  colorName?: string;
  colorCode?: string;
  thicknessMm?: number;
  sheetWidthMm?: number;
  sheetHeightMm?: number;
  /** Aynı özellikte kaç ayrı parça kaydı açılacak. */
  copies?: number;
}

export interface BatchCreateResult {
  created: number;
  plateIds: string[];
  /** Bu işlemde kendiliğinden açılan katalog kayıtları. */
  autoCreated: {
    categories: string[];
    brands: string[];
    colors: string[];
    sizes: string[];
    thicknesses: string[];
    templates: string[];
  };
}

/** Ürün türü (şablon) özelliklerden bulunur ya da açılır. */
export interface EnsureTemplateInput {
  categoryName: string;
  brandName?: string;
  colorName?: string;
  colorCode?: string;
  thicknessMm?: number;
  sheetWidthMm?: number;
  sheetHeightMm?: number;
  variant?: string;
  templateName?: string;
  measurementType?: MeasurementType;
}

export interface EnsureTemplateResult {
  template: MaterialTemplate;
  /** false → aynı özellikte tür zaten vardı, o döndü (kopya açılmadı). */
  created: boolean;
  autoCreated: BatchCreateResult['autoCreated'];
}

/**
 * "Bu ürün türü yok, kaydet": katalog kayıtları (tür/marka/renk/kalınlık/ebat)
 * yoksa açılır; aynı özellikte tür varsa o döner.
 */
export async function ensureTemplate(input: EnsureTemplateInput): Promise<EnsureTemplateResult | EnsureTemplatePending> {
  const { data } = await api.post<EnsureTemplateResult | EnsureTemplatePending>('/plates/ensure-template', input);
  return data;
}

/**
 * Ayrıntılı katalogda yeni ürün türü sistem sahibi onayına gider: tür henüz yoktur (`template` null).
 * Kullanıcı kalemi stoksuz (adla) sürdürebilir; onaylanınca katalogda görünür.
 */
export interface EnsureTemplatePending {
  template: null;
  created: false;
  pendingApproval: true;
  message: string;
  changeRequest: ChangeRequest;
}

export function isEnsurePending(r: EnsureTemplateResult | EnsureTemplatePending): r is EnsureTemplatePending {
  return r.template === null;
}

/** Tek istekte birden çok stok kalemi ekler. */
export async function createPlatesBatch(
  items: BatchPlateItem[],
): Promise<BatchCreateResult> {
  const { data } = await api.post<BatchCreateResult>('/plates/batch', { items });
  return data;
}

// ── Katalog bakımı (kopya temizliği) ─────────────────────────────────────
export interface DuplicateGroup {
  label: string;
  keepId: string;
  mergeIds: string[];
}

export interface DedupeReport {
  categories: DuplicateGroup[];
  brands: DuplicateGroup[];
  colors: DuplicateGroup[];
  sizes: DuplicateGroup[];
  thicknesses: DuplicateGroup[];
  templates: DuplicateGroup[];
  merged: number;
}

/** Kopyaları yalnızca listeler (hiçbir şey değiştirmez). */
export async function fetchCatalogDuplicates(): Promise<DedupeReport> {
  const { data } = await api.get<DedupeReport>('/material-catalog/duplicates');
  return data;
}

/** Kopyaları birleştirir; bağlı kayıtlar korunan kayda taşınır. */
export async function dedupeCatalog(): Promise<DedupeReport> {
  const { data } = await api.post<DedupeReport>('/material-catalog/dedupe');
  return data;
}

/**
 * Başka işletmelerin kataloğunda kayıtlı benzer ürün türü: yalnız katalog özellikleri
 * (işletme kimliği, stok, fiyat yok).
 */
export interface CommunityTemplate {
  categoryName: string;
  templateName: string;
  measurementType: MeasurementType;
  brandName: string | null;
  colorName: string | null;
  colorCode: string | null;
  thicknessMm: number | null;
  sheetWidthMm: number | null;
  sheetHeightMm: number | null;
  variant: string | null;
  /** Bu özellikte ürün türü olan işletme sayısı. */
  shops: number;
}

export interface CommunityTemplateQuery {
  q?: string;
  categoryName?: string;
  brandName?: string;
  colorName?: string;
  thicknessMm?: number;
  sheetWidthMm?: number;
  sheetHeightMm?: number;
}

/** Yeni ürün türü eklerken: benzer, kendi kataloğunuzda olmayan türler (tür ya da arama sözcüğü şart). */
export async function fetchCommunityTemplates(query: CommunityTemplateQuery): Promise<CommunityTemplate[]> {
  const { data } = await api.get<CommunityTemplate[]>('/material-templates/community', { params: query });
  return data;
}

// ── Artık eşleştirme & satın alma önerisi ──
export interface OffcutCandidate {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
  businessQty: number;
  customerQty: number;
  wasteRatio: number;
  plate?: Plate;
}

/** Parçanın (mm) sığdığı daha küçük stok tabakaları — az fireli önce. */
export async function fetchOffcutMatch(params: {
  plateId?: string;
  templateId?: string;
  customerId?: string;
  widthMm: number;
  heightMm: number;
}): Promise<OffcutCandidate[]> {
  const { data } = await api.get<OffcutCandidate[]>('/plates/offcut-match', { params });
  return data;
}

export interface ReorderLine {
  plateId: string;
  name: string;
  plate?: Plate;
  sku: string | null;
  quantityInStock: number;
  reorderLevel: number;
  suggestedQty: number;
  /** Tabakada sipariş edilecek tam ebat. */
  sheetWidthMm?: number | null;
  sheetHeightMm?: number | null;
  lastUnitPrice: number | null;
  lastPurchaseDate: string | null;
}

export interface ReorderGroup {
  supplier: { id: string; name: string; phone: string | null } | null;
  lines: ReorderLine[];
  estimatedTotal: number;
}

/** Sipariş seviyesinin altındaki kalemler, son tedarikçiye göre gruplu. */
export async function fetchReorderSuggestions(): Promise<ReorderGroup[]> {
  const { data } = await api.get<ReorderGroup[]>('/plates/reorder-suggestions');
  return data;
}
