import type { Plate, PlateBrief } from '../types';

/** Kalan (kesilmiş) m² — yalnızca tabaka (AREA) malzemede anlamlı. */
export function plateRemainingM2(plate: Pick<PlateBrief, 'widthMm' | 'heightMm'>): number | null {
  const w = Number(plate.widthMm);
  const h = Number(plate.heightMm);
  if (!w || !h) return null;
  return (w / 1000) * (h / 1000);
}

/**
 * Tabaka malzemenin kalan ebat bilgisi: "Kalan: 1350x1000 1.35m²".
 * AREA dışı tip veya ebat yoksa null döner.
 */
export function plateRemainingLabel(
  plate: Pick<PlateBrief, 'measurementType' | 'widthMm' | 'heightMm'>,
): string | null {
  if (plate.measurementType && plate.measurementType !== 'area') return null;
  const m2 = plateRemainingM2(plate);
  if (m2 == null) return null;
  return `Kalan: ${Number(plate.widthMm)}x${Number(plate.heightMm)} ${m2.toFixed(2)}m²`;
}

/**
 * Liste/açılır menüde tek satırlık plaka etiketi:
 * "Pleksi[XXXX] 2.8x1350x2000 · Kalan: 1350x1000 1.35m²".
 * Kalan ebat hesaplanamazsa yalnızca ad döner.
 */
export function plateLabel(plate: PlateBrief): string {
  const rem = plateRemainingLabel(plate);
  return rem ? `${plate.name} · ${rem}` : plate.name;
}

/**
 * Tabaka KESİLMİŞ mi? (kalan ebat, türün standart tabaka ebadından küçük)
 * Şerit/rulo (AREA dışı) veya standart ebat tanımsızsa false — vurgulanmaz.
 */
export function isPartialSheet(
  plate: Pick<PlateBrief, 'measurementType' | 'widthMm' | 'heightMm' | 'template'>,
): boolean {
  if (plate.measurementType && plate.measurementType !== 'area') return false;
  const std = plate.template?.defaultSize;
  if (!std) return false;
  const w = Number(plate.widthMm);
  const h = Number(plate.heightMm);
  if (!w || !h) return false;
  return w < Number(std.widthMm) || h < Number(std.heightMm);
}

/** Ölçü değeri → okunur metin ("1350", "2.8"); boş/sıfır ise null. */
function dim(value: unknown): string | null {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? String(n) : null;
}

/** Ölçü kalıbındaki tek değer: sayı ya da eksik ("—"). */
const DIM_TOKEN = '([\\d.,]+|—)';
const DIMS_RE = new RegExp(`(^|\\s)${DIM_TOKEN}x${DIM_TOKEN}x${DIM_TOKEN}(?=\\s|$)`, 'g');

/**
 * Otomatik üretilmiş addaki "—" yer tutucularını temizler (yalnız GÖSTERİM).
 * Sunucu eksik marka/renk/ebadı "—" ile doldurur: "Pleksi —[—] —x—x—".
 *   "Pleksi —[—] 3x—x—"         → "Pleksi 3 mm"
 *   "Mega[—] —x1350x2000"       → "Mega 1350x2000"
 *   "—[Kırmızı 12] 2.8x1350x2000" → "[Kırmızı 12] 2.8x1350x2000"
 * Yer tutucu yoksa ad olduğu gibi döner.
 */
export function stripNamePlaceholders(raw: string | null | undefined): string {
  const s = (raw ?? '').trim();
  if (!s.includes('—')) return s;
  return s
    .replace(DIMS_RE, (_m, lead: string, t: string, w: string, h: string) => {
      const ok = (v: string) => v !== '—';
      if (ok(t) && ok(w) && ok(h)) return `${lead}${t}x${w}x${h}`;
      const size = ok(w) && ok(h) ? `${w}x${h}` : '';
      const thick = ok(t) ? `${t} mm` : '';
      return `${lead}${[size, thick].filter(Boolean).join(' ')}`;
    })
    .replace(/\[\s*—\s*\]/g, '') // boş renk: "[—]"
    .replace(/(^|\s)—(?=\[)/g, '$1') // eksik marka: "—[Renk]"
    .replace(/(^|\s)—(?=\s|$)/g, '$1') // kalan tek başına "—"
    .replace(/\s+/g, ' ')
    .replace(/(\s*·\s*)+/g, ' · ') // boşalan "a ·  · b" ayraçları
    .replace(/^\s*·\s*|\s*·\s*$/g, '')
    .trim();
}

/** Liste başlığı için kısa ölçü: "3 mm · 1350×2000 mm" (eksikler atlanır). */
export function plateSizeSummary(
  plate: Pick<PlateBrief, 'measurementType' | 'widthMm' | 'heightMm' | 'thicknessMm'>,
): string {
  const w = dim(plate.widthMm);
  const h = dim(plate.heightMm);
  const t = dim(plate.thicknessMm);
  const size =
    plate.measurementType === 'length'
      ? h
        ? `${h} mm yükseklik`
        : ''
      : w && h
        ? `${w}×${h} mm`
        : '';
  return [t ? `${t} mm` : '', size].filter(Boolean).join(' · ');
}

/** Sayı metni sade: "2.00" → "2", "2.80" → "2.8" (kayıtlı adlardaki ölçüler). */
function plainNumber(v: string): string {
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) ? String(n) : v;
}

const AUTO_NAME_RE = /^(.+?)\s*\[([^\]]*)\]\s+([\d.,]+)\s*[x×]\s*([\d.,]+)\s*[x×]\s*([\d.,]+)$/;

/**
 * Sunucunun ürettiği ad ("Alüminyum Kompozit Alucobond[Antrasit] 4.00×1500.00×4050.00") okunur hâle getirilir:
 * "Alüminyum Kompozit · Alucobond · Antrasit · 4 mm". Tür adı biliniyorsa marka ondan ayrılır, tür adıyla aynı marka
 * bir kez yazılır ("Dekota Dekota[Beyaz]" → "Dekota · Beyaz"); ebat başlığa yazılmaz (kartın ölçü satırında). Elle
 * verilmiş ya da bu kalıba uymayan ad için ``null``.
 */
export function prettyAutoName(name: string, category?: string | null): string | null {
  const m = AUTO_NAME_RE.exec(name.trim());
  if (!m) return null;
  const [, base, color, t] = m;
  const same = (a: string, b: string) => a.toLocaleLowerCase('tr') === b.toLocaleLowerCase('tr');
  const parts: string[] = [];
  const cat = (category ?? '').trim();
  let brand = base.trim();
  if (cat && brand.toLocaleLowerCase('tr').startsWith(cat.toLocaleLowerCase('tr'))) {
    parts.push(cat);
    brand = brand.slice(cat.length).trim();
  }
  if (brand && !(parts.length && same(brand, parts[0]))) parts.push(brand);
  if (color.trim()) parts.push(color.trim());
  const th = Number(t.replace(',', '.'));
  if (th > 0) parts.push(`${plainNumber(t)} mm`);
  return parts.join(' · ') || null;
}

/**
 * Kartlarda gösterilecek temiz başlık (veri DEĞİŞMEZ). Addaki "—" yer
 * tutucuları atılır; geriye anlamlı bir şey kalmazsa (boş ya da yalnız tür adı)
 * şablon/tür adı + ölçülere düşülür: "Pleksi · 3 mm · 1350×2000 mm".
 */
export function displayPlateName(
  plate: Pick<PlateBrief, 'name' | 'measurementType' | 'widthMm' | 'heightMm' | 'thicknessMm'> & {
    template?: { name?: string | null; category?: { name?: string | null } | null } | null;
  },
): string {
  const cleaned = stripNamePlaceholders(plate.name);
  const category = plate.template?.category?.name?.trim() ?? '';
  const pretty = cleaned ? prettyAutoName(cleaned, category) : null;
  if (pretty) return pretty;
  const same = (a: string, b: string) => a.toLocaleLowerCase('tr') === b.toLocaleLowerCase('tr');
  if (cleaned && !(category && same(cleaned, category))) return cleaned;
  const base = stripNamePlaceholders(plate.template?.name) || category || cleaned || 'Malzeme';
  const size = plateSizeSummary(plate);
  return size ? `${base} · ${size}` : base;
}

/** Bir plakanın sahip etiketi: konsinye ise müşteri adları, değilse "İşletme". */
export function plateOwnerLabel(p: Plate): string {
  return p.owners?.length ? p.owners.join(', ') : 'İşletme';
}

/**
 * Seçici alt satırı — PARÇAYA özel bilgi: kalan ebat/uzunluk + sahibi.
 * Tür ve malzeme adı grup başlıklarında olduğu için burada tekrarlanmaz.
 */
export function platePickSublabel(p: Plate): string {
  const parts: string[] = [];
  if (p.measurementType === 'length') {
    const h = Number(p.heightMm);
    parts.push(`${h ? `${h}mm × ` : ''}${Number(p.quantityInStock)} m`);
  } else {
    const rem = plateRemainingLabel(p);
    if (rem) parts.push(rem);
  }
  parts.push(`👤 ${plateOwnerLabel(p)}`);
  return parts.join(' · ');
}

const positive = (v: unknown): number | null => {
  const n = Number(v);
  return v == null || v === '' || !Number.isFinite(n) || n <= 0 ? null : n;
};
const plainNum = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

/**
 * Kalemdeki malzemenin adı KULLANILAN ebatla (sunucudaki usedPlateName ile aynı kural): 150×300
 * tabakanın 150×120'si kullanıldıysa "… 3.00x150.00x120.00". Tabaka (m²) dışında ad değişmez.
 * Ayrıntılı adda ebat kısmı değiştirilir / eklenir; basit katalog adına (yalnız tür) "150×120 mm" eklenir.
 */
export function usedPlateName(
  plate: Pick<Plate, 'name' | 'measurementType'>,
  widthMm?: number | string | null,
  heightMm?: number | string | null,
  unit?: string | null,
): string {
  const name = plate.name ?? '';
  const w = positive(widthMm);
  const h = positive(heightMm);
  if ((unit ?? plate.measurementType) !== 'area' || w == null || h == null) return name;
  const size = `x${w.toFixed(2)}x${h.toFixed(2)}`;
  if (/x[\d.—]+x[\d.—]+$/.test(name)) return name.replace(/x[\d.—]+x[\d.—]+$/, size);
  if (/(\d+\.\d{2}|—)$/.test(name)) return `${name}${size}`;
  return `${name} ${plainNum(w)}×${plainNum(h)} mm`;
}

/**
 * Stoksuz kalemin ürün türünden adı, kalemin ebadıyla: türün adındaki varsayılan ebat ("1220×2440")
 * kalemin ebadıyla değişir; adda ebat yoksa sona eklenir.
 */
export function usedTemplateName(
  t: { name: string; defaultSize?: { widthMm: number | string; heightMm: number | string } | null },
  widthMm?: number | string | null,
  heightMm?: number | string | null,
): string {
  const name = stripNamePlaceholders(t.name) || t.name;
  const w = positive(widthMm);
  const h = positive(heightMm);
  if (w == null || h == null) return name;
  const next = `${plainNum(w)}×${plainNum(h)}`;
  const dw = positive(t.defaultSize?.widthMm);
  const dh = positive(t.defaultSize?.heightMm);
  const old = dw != null && dh != null ? `${plainNum(dw)}×${plainNum(dh)}` : null;
  if (old && name.includes(old)) return name.replace(old, next);
  return `${name} ${next}`;
}

/** Stok miktarının birimi: rulo/şerit metre, ağırlık kg, tabaka ve adetli malzeme adet. */
export function stockQtyUnit(measurementType?: string | null): string {
  return measurementType === 'length' ? 'm' : measurementType === 'weight' ? 'kg' : 'adet';
}

/**
 * Tabakanın standart ebadı hiçbir yerde yazılı değil (ne kalemde ne ürün türünde): alımda en/boy sorulur.
 * Sorulmazsa sunucu "en ve boy tanımlı olmalı" diyor, alım ekrandan hiç kaydedilemiyordu.
 */
export function needsSheetSize(p?: Pick<Plate, 'measurementType' | 'sizeId' | 'template'>): boolean {
  return p?.measurementType === 'area' && !p.sizeId && !p.template?.defaultSize;
}
