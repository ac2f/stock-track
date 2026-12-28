import { normalizeName, normalizeNumber, sizeKey } from './catalog-key.util';

/**
 * Fiyat çatısı eşleşmesi: hangi çatı hangi stok kalemini kapsar, birden çok
 * çatı uyarsa hangisi geçerlidir. Veritabanından bağımsız saf fonksiyonlar.
 */

/** Çatının kapsamı (boş alan = hepsi). */
export interface RuleScope {
  categoryId: string;
  brandId?: string | null;
  brand?: { name: string } | null;
  thicknessId?: string | null;
  thickness?: { valueMm: number | string } | null;
  colorId?: string | null;
  color?: { name: string; code?: string | null } | null;
  sizeId?: string | null;
  size?: { widthMm: number | string; heightMm: number | string } | null;
  variant?: string | null;
  /** Hariç tutulanlar ("X rengi hariç", "Y markası hariç"): kapsama girse de bu kalemler dışarıda. */
  exclusions?: RuleExclusions | null;
}

/** Hariç tutulan bir katalog kaydı: kimliği, eşleşme anahtarı (kopya kayıtlara karşı) ve okunur adı. */
export interface ExcludedRef {
  id: string;
  key: string;
  label: string;
}

export interface RuleExclusions {
  brands?: ExcludedRef[];
  colors?: ExcludedRef[];
  thicknesses?: ExcludedRef[];
  sizes?: ExcludedRef[];
}

export const brandRef = (b: { id: string; name: string }): ExcludedRef => ({ id: b.id, key: normalizeName(b.name), label: b.name });
export const colorRef = (c: { id: string; name: string; code?: string | null }): ExcludedRef => ({
  id: c.id, key: colorText(c.name, c.code), label: c.code ? `${c.name} ${c.code}` : c.name,
});
export const thicknessRef = (t: { id: string; valueMm: number | string }): ExcludedRef => ({
  id: t.id, key: normalizeNumber(t.valueMm), label: `${Number(t.valueMm)} mm`,
});
export const sizeRef = (z: { id: string; widthMm: number | string; heightMm: number | string }): ExcludedRef => ({
  id: z.id, key: sizeKey(z.widthMm, z.heightMm), label: `${Number(z.widthMm)}×${Number(z.heightMm)}`,
});

/** Hariç tutulan kayıt sayısı (özgüllük ve etiket için). */
export function exclusionCount(ex: RuleExclusions | null | undefined): number {
  return ex ? (ex.brands?.length ?? 0) + (ex.colors?.length ?? 0) + (ex.thicknesses?.length ?? 0) + (ex.sizes?.length ?? 0) : 0;
}

/** Stok kaleminin çatı eşleşmesinde kullanılan özellikleri. */
export interface PlateFacts {
  categoryId: string;
  brandId: string | null;
  brandName: string;
  thicknessId: string | null;
  thicknessKey: string;
  colorId: string | null;
  /** Renk adı + kod ("beyaz|1001"); aynı adlı farklı kodlar ayrıdır. */
  colorName: string;
  sizeId: string | null;
  /** Standart tabaka ebadının anahtarı ("1220.00x2440.00"), bilinmiyorsa boş. */
  sizeKey: string;
  variant: string;
}

/** Eşleşme için gereken stok kalemi alanları (MaterialPlate'in alt kümesi). */
export interface PlateLike {
  brandId?: string | null;
  brand?: string | null;
  thicknessId?: string | null;
  thicknessMm?: number | string | null;
  colorId?: string | null;
  color?: string | null;
  colorCode?: string | null;
  sizeId?: string | null;
  variant?: string | null;
  template?: {
    categoryId: string;
    defaultBrandId?: string | null;
    defaultBrand?: { name: string } | null;
    defaultThicknessId?: string | null;
    defaultThickness?: { valueMm: number | string } | null;
    defaultColorId?: string | null;
    defaultColor?: { name: string; code?: string | null } | null;
    defaultSizeId?: string | null;
    defaultSize?: { widthMm: number | string; heightMm: number | string } | null;
    defaultVariant?: string | null;
  } | null;
}

/**
 * Kalemin özellikleri: kalemde girilen değer, yoksa ürün türünden gelen.
 * Ebat her zaman standart tabakadır (kalan/kesilmiş ebat fiyatı değiştirmez).
 */
export function plateFacts(plate: PlateLike): PlateFacts | null {
  const t = plate.template;
  if (!t) return null;
  const sizeId = plate.sizeId ?? t.defaultSizeId ?? null;
  const std =
    t.defaultSize && (sizeId == null || sizeId === (t.defaultSizeId ?? null))
      ? sizeKey(t.defaultSize.widthMm, t.defaultSize.heightMm)
      : '';
  const thickness = plate.thicknessMm ?? t.defaultThickness?.valueMm ?? null;
  return {
    categoryId: t.categoryId,
    brandId: plate.brandId ?? t.defaultBrandId ?? null,
    brandName: normalizeName(plate.brand ?? t.defaultBrand?.name),
    thicknessId: plate.thicknessId ?? t.defaultThicknessId ?? null,
    thicknessKey: thickness == null ? '' : normalizeNumber(thickness),
    colorId: plate.colorId ?? t.defaultColorId ?? null,
    colorName: plate.color
      ? colorText(plate.color, plate.colorCode)
      : t.defaultColor
        ? colorText(t.defaultColor.name, t.defaultColor.code)
        : '',
    sizeId,
    sizeKey: std,
    variant: normalizeName(plate.variant ?? t.defaultVariant),
  };
}

/** Renk eşleşme metni: ad + kod (Beyaz 1001 ≠ Beyaz 2002). */
export function colorText(name: string | null | undefined, code: string | null | undefined): string {
  const n = normalizeName(name);
  return n ? `${n}|${normalizeName(code)}` : '';
}

/** Kimlik ya da (kopya katalog kayıtlarına karşı) normalize değer tutuyor mu. */
function same(
  ruleId: string | null | undefined,
  ruleKey: string,
  plateId: string | null,
  plateKey: string,
): boolean {
  if (ruleId && plateId && ruleId === plateId) return true;
  return !!ruleKey && ruleKey === plateKey;
}

export function ruleMatches(rule: RuleScope, f: PlateFacts): boolean {
  if (rule.categoryId !== f.categoryId) return false;
  if (rule.brandId && !same(rule.brandId, normalizeName(rule.brand?.name), f.brandId, f.brandName)) {
    return false;
  }
  if (
    rule.thicknessId &&
    !same(
      rule.thicknessId,
      rule.thickness ? normalizeNumber(rule.thickness.valueMm) : '',
      f.thicknessId,
      f.thicknessKey,
    )
  ) {
    return false;
  }
  if (
    rule.colorId &&
    !same(rule.colorId, rule.color ? colorText(rule.color.name, rule.color.code) : '', f.colorId, f.colorName)
  ) {
    return false;
  }
  if (
    rule.sizeId &&
    !same(
      rule.sizeId,
      rule.size ? sizeKey(rule.size.widthMm, rule.size.heightMm) : '',
      f.sizeId,
      f.sizeKey,
    )
  ) {
    return false;
  }
  const variant = normalizeName(rule.variant);
  if (variant && variant !== f.variant) return false;
  const ex = rule.exclusions;
  if (ex) {
    const hit = (list: ExcludedRef[] | undefined, id: string | null, key: string) =>
      !!list?.some((r) => same(r.id, r.key, id, key));
    if (
      hit(ex.brands, f.brandId, f.brandName) ||
      hit(ex.colors, f.colorId, f.colorName) ||
      hit(ex.thicknesses, f.thicknessId, f.thicknessKey) ||
      hit(ex.sizes, f.sizeId, f.sizeKey)
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Özgüllük: önce dolu alan sayısı, eşitlikte alanın fiyata etkisi
 * (kalınlık > ebat > marka > alt tür > renk). Ağırlıklar ikinin kuvveti
 * olduğundan farklı alan kümeleri hiçbir zaman eşit puan almaz; aynı kümede
 * aynı kaleme uyan iki çatı ancak kopya olabilir, o da engellenir.
 */
export function ruleSpecificity(rule: RuleScope): number {
  const parts: [unknown, number][] = [
    [rule.thicknessId, 16],
    [rule.sizeId, 8],
    [rule.brandId, 4],
    [normalizeName(rule.variant), 2],
    [rule.colorId, 1],
  ];
  let count = 0;
  let weight = 0;
  for (const [value, w] of parts) {
    if (value) {
      count++;
      weight += w;
    }
  }
  // Hariç süzgeci olan çatı, aynı alanları tutan süzgeçsizden özel; bir alan daha tutandan değil.
  return count * 100 + weight + (exclusionCount(rule.exclusions) ? 50 : 0);
}

/** Kaleme uyan çatılardan geçerli olanı (en özel); uyan yoksa null. */
export function pickRule<R extends RuleScope>(rules: R[], f: PlateFacts): R | null {
  let best: R | null = null;
  let bestScore = -1;
  for (const r of rules) {
    if (!ruleMatches(r, f)) continue;
    const score = ruleSpecificity(r);
    if (score > bestScore) {
      best = r;
      bestScore = score;
    }
  }
  return best;
}

/** İki çatı aynı kapsamı mı tanımlıyor (kopya engeli). */
export function sameScope(a: RuleScope, b: RuleScope): boolean {
  return (
    a.categoryId === b.categoryId &&
    (a.brandId ?? null) === (b.brandId ?? null) &&
    (a.thicknessId ?? null) === (b.thicknessId ?? null) &&
    (a.colorId ?? null) === (b.colorId ?? null) &&
    (a.sizeId ?? null) === (b.sizeId ?? null) &&
    normalizeName(a.variant) === normalizeName(b.variant) &&
    exclusionSig(a.exclusions) === exclusionSig(b.exclusions)
  );
}

function exclusionSig(ex: RuleExclusions | null | undefined): string {
  const ids = (l?: ExcludedRef[]) => (l ?? []).map((r) => r.id).sort().join(',');
  return ex ? [ids(ex.brands), ids(ex.colors), ids(ex.thicknesses), ids(ex.sizes)].join('|') : '|||';
}

/**
 * Okunur ad: "Pleksi · Akpolimer · Dökme · 2.8 mm · Beyaz · 1220×2440".
 * Kapsam yalnız kategoriyse "Tüm Pleksi".
 */
export function ruleLabel(rule: RuleScope & { category?: { name: string } | null }): string {
  const cat = rule.category?.name ?? 'Malzeme';
  const parts = [
    rule.brand?.name,
    rule.variant?.trim() || null,
    rule.thickness ? `${Number(rule.thickness.valueMm)} mm` : null,
    rule.color ? (rule.color.code ? `${rule.color.name} ${rule.color.code}` : rule.color.name) : null,
    rule.size ? `${Number(rule.size.widthMm)}×${Number(rule.size.heightMm)}` : null,
  ].filter((p): p is string => !!p);
  const base = parts.length ? [cat, ...parts].join(' · ') : `Tüm ${cat}`;
  const ex = rule.exclusions;
  const out = ex
    ? [...(ex.brands ?? []), ...(ex.thicknesses ?? []), ...(ex.colors ?? []), ...(ex.sizes ?? [])].map((r) => r.label)
    : [];
  return out.length ? `${base} (${out.join(', ')} hariç)` : base;
}
