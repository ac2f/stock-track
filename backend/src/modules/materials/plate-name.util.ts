/**
 * Plaka (stok kalemi) görünen adı.
 *
 * Ad HER ZAMAN kalemin kendi alanlarından türetilir (tür + marka[renk kod] + kalınlık x ebat); elle ad
 * yazılmaz, eskiden elle yazılmış adlar da açılışta silinir (catalog-names-migration.ts). Böylece ad
 * eskimez: marka/renk değişince ad da kendiliğinden güncel kalır.
 *
 * Basit katalog kipindeki işletmede görünen ad yalnız türün adıdır (bkz. `MaterialPlate.name`).
 *
 * Biçim ön yüzdeki eski öneriyle BİREBİR aynıdır: "Pleksi Akpolimer[Şeffaf K-1] 3.00x1220.00x2440.00".
 */
type Num = number | string | null | undefined;

export interface PlateNameSource {
  brand?: string | null;
  color?: string | null;
  colorCode?: string | null;
  thicknessMm?: Num;
  sizeId?: string | null;
  template?: {
    defaultSizeId?: string | null;
    defaultSize?: { widthMm: Num; heightMm: Num } | null;
    category?: { name?: string | null } | null;
  } | null;
}

/** Veritabanı biçimi korunur ("3.00"); düz sayı gelirse iki ondalığa tamamlanır. */
const fmt = (v: Num): string | null => (v == null || v === '' ? null : typeof v === 'number' ? v.toFixed(2) : String(v));

/**
 * Türetilmiş ad. Ebat, yalnız kalemin ebadı şablonun varsayılanıyla aynıysa (ya da `size` açıkça
 * verilmişse) yazılır; kalemde hiç ebat yoksa "—x—". Şablon yüklü değilse ebat atlanır (yanlış değer
 * yazmaktansa eksik bırakılır).
 */
export function derivePlateName(p: PlateNameSource, size?: { widthMm: Num; heightMm: Num } | null): string {
  const type = p.template?.category?.name?.trim();
  const brand = p.brand ?? '—';
  const color = p.color ? (p.colorCode ? `${p.color} ${p.colorCode}` : p.color) : '—';
  const thickness = fmt(p.thicknessMm) ?? '—';
  const dims = size ?? (p.sizeId && p.sizeId === p.template?.defaultSizeId ? p.template?.defaultSize : null);
  const sizePart = dims ? `x${fmt(dims.widthMm)}x${fmt(dims.heightMm)}` : !p.sizeId ? 'x—x—' : '';
  return `${type ? `${type} ` : ''}${brand}[${color}] ${thickness}${sizePart}`;
}

/** Ölçü değeri okunur metne: "3.00" → "3", "2.80" → "2,8" (Türkçe ondalık). Boş/geçersizse null. */
function plain(v: Num): string | null {
  const n = Number(v);
  if (v == null || v === '' || !Number.isFinite(n) || n <= 0) return null;
  return String(Math.round(n * 100) / 100).replace('.', ',');
}

export interface TemplateNameSource {
  category?: { name?: string | null } | null;
  defaultBrand?: { name?: string | null } | null;
  defaultColor?: { name?: string | null; code?: string | null } | null;
  defaultThickness?: { valueMm: Num } | null;
  defaultSize?: { widthMm: Num; heightMm: Num } | null;
  defaultVariant?: string | null;
}

/**
 * Ürün türünün (şablon) adı: elle yazılmaz, HER ZAMAN özelliklerinden üretilir.
 * "Pleksi Akpolimer Beyaz K-1 3 mm 1220×2440 Dökme" — tür + marka + renk (kodu) + kalınlık + ebat + alt tür;
 * olmayan özellik atlanır (yalnız tür seçilmişse ad türün adıdır). Tür adıyla aynı marka bir kez yazılır
 * ("Dekota Dekota" değil "Dekota").
 */
export function deriveTemplateName(t: TemplateNameSource): string {
  const clean = (v?: string | null) => (v ?? '').trim().replace(/\s+/g, ' ');
  const type = clean(t.category?.name);
  const brand = clean(t.defaultBrand?.name);
  const color = t.defaultColor ? [clean(t.defaultColor.name), clean(t.defaultColor.code)].filter(Boolean).join(' ') : '';
  const thick = plain(t.defaultThickness?.valueMm);
  const w = plain(t.defaultSize?.widthMm);
  const h = plain(t.defaultSize?.heightMm);
  const same = (a: string, b: string) => a.toLocaleLowerCase('tr') === b.toLocaleLowerCase('tr');
  const parts = [
    type,
    brand && !same(brand, type) ? brand : '',
    color,
    thick ? `${thick} mm` : '',
    w && h ? `${w}×${h}` : '',
    clean(t.defaultVariant),
  ].filter(Boolean);
  return parts.join(' ') || 'Ürün türü';
}

/** Kalemde kullanılan ebat (mm); tabaka (m²) dışındaki birimlerde ebat ada girmez. */
export interface UsedSize {
  widthMm?: Num;
  heightMm?: Num;
  /** Kalemin fiyatlama birimi; boşsa malzemenin ölçüm tipi. 'area' dışında ebat yazılmaz. */
  unit?: string | null;
}

const positive = (v: Num): number | null => {
  const n = Number(v);
  return v == null || v === '' || !Number.isFinite(n) || n <= 0 ? null : n;
};

/**
 * Kalemdeki malzemenin adı, KULLANILAN ebatla: 150×300 tabakanın 150×120'si kullanıldıysa ad
 * "… 3.00x150.00x120.00" olur (stoktaki tabakanın ebadı değil). Teklif, satış, işleme, belge ve cari
 * ekstresi aynı adı kullanır. Basit katalog kipinde tür adı + ebat ("Pleksi 150×120 mm").
 */
export function usedPlateName(
  plate: PlateNameSource & { measurementType?: string | null },
  used: UsedSize,
  simple = false,
): string {
  const unit = used.unit ?? plate.measurementType ?? null;
  const w = positive(used.widthMm);
  const h = positive(used.heightMm);
  const type = plate.template?.category?.name?.trim();
  if (unit !== 'area' || w == null || h == null) {
    return simple && type ? type : derivePlateName(plate);
  }
  if (simple && type) return `${type} ${plain(w)}×${plain(h)} mm`;
  return derivePlateName(plate, { widthMm: w, heightMm: h });
}

/**
 * Malzemenin ebatsız adı: aynı malzemenin farklı ebattaki tabakaları tek satırda toplanırken
 * ("Pleksi Akpolimer[Şeffaf K-1] 3.00"). Basit katalog kipinde yalnız tür adı.
 */
export function plateKindName(plate: PlateNameSource, simple = false): string {
  const type = plate.template?.category?.name?.trim();
  if (simple && type) return type;
  // Varsayılan ebattan farklı bir ebat kimliği: ad ebat yazmadan üretilir.
  return derivePlateName({ ...plate, sizeId: 'ebatsız', template: { category: plate.template?.category } });
}

/**
 * Stoksuz kalemin ürün türünden adı (saklanmaz, her okunuşta türden üretilir): türün adı, varsayılan
 * ebat yerine kalemin ebadıyla ("Pleksi Akpolimer Beyaz 3 mm 1500×1200").
 */
export function usedTemplateName(t: TemplateNameSource & { name?: string | null }, used: UsedSize): string {
  const w = positive(used.widthMm);
  const h = positive(used.heightMm);
  const area = (used.unit ?? 'area') === 'area';
  if (!t.category && t.name) {
    // İlişkiler yüklenmemişse saklı ad + ebat.
    return area && w != null && h != null ? `${t.name} (${plain(w)}×${plain(h)} mm)` : t.name;
  }
  return deriveTemplateName({ ...t, defaultSize: area && w != null && h != null ? { widthMm: w, heightMm: h } : t.defaultSize });
}
