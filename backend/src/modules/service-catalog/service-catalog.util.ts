/**
 * Hizmet kataloğunun saf kuralları (veritabanından bağımsız, sınanabilir):
 * ölçüye göre kademe seçimi ve kombinasyon indirimi.
 */

export interface TierLike {
  id: string;
  minMeasure?: number | null;
  maxMeasure?: number | null;
  sortOrder?: number;
}

/**
 * Ölçüye uyan kademe: [min, max) aralığında (alt sınır dahil, üst hariç; boş sınır açık).
 * Ölçü verilmezse ilk kademe; uyan yoksa null.
 */
export function pickTier<T extends TierLike>(tiers: T[], measure?: number | null): T | null {
  const sorted = [...tiers].sort(
    (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || (a.minMeasure ?? -Infinity) - (b.minMeasure ?? -Infinity),
  );
  if (measure == null || !Number.isFinite(measure)) return sorted[0] ?? null;
  return (
    sorted.find(
      (t) => (t.minMeasure == null || measure >= Number(t.minMeasure)) && (t.maxMeasure == null || measure < Number(t.maxMeasure)),
    ) ?? null
  );
}

export interface BundleLike {
  id: string;
  name: string;
  serviceTypeIds: string[];
  discountKind: 'percent' | 'fixed';
  discountValue: number;
  isActive?: boolean;
}

export interface ServiceLine {
  serviceTypeId?: string | null;
  lineTotal: number;
}

export interface BundleDiscount<B> {
  bundle: B;
  /** Paketteki hizmetlerin teklifteki toplamı (indirimin uygulandığı tutar). */
  base: number;
  amount: number;
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Teklifteki hizmetlere uyan en büyük kombinasyon indirimi: paketteki hizmet türlerinin hepsi (en az iki)
 * teklifte olmalı. Yüzde indirim paketteki hizmetlerin toplamına uygulanır; sabit indirim o toplamı aşmaz.
 */
export function bestBundle<B extends BundleLike>(bundles: B[], lines: ServiceLine[]): BundleDiscount<B> | null {
  const present = new Set(lines.map((l) => l.serviceTypeId).filter((x): x is string => !!x));
  let best: BundleDiscount<B> | null = null;
  for (const b of bundles) {
    if (b.isActive === false) continue;
    const ids = [...new Set(b.serviceTypeIds ?? [])];
    if (ids.length < 2 || !ids.every((id) => present.has(id))) continue;
    const base = round2(lines.filter((l) => l.serviceTypeId && ids.includes(l.serviceTypeId)).reduce((s, l) => s + Number(l.lineTotal), 0));
    if (base <= 0) continue;
    const v = Number(b.discountValue) || 0;
    const amount = round2(b.discountKind === 'percent' ? (base * Math.min(100, Math.max(0, v))) / 100 : Math.min(base, Math.max(0, v)));
    if (amount > 0 && (!best || amount > best.amount)) best = { bundle: b, base, amount };
  }
  return best;
}

/** Belgedeki indirim satırının metni: "Kombinasyon indirimi — Harf paketi (%10)". */
export function bundleLabel(b: BundleLike): string {
  const v = Number(b.discountValue);
  const how = b.discountKind === 'percent' ? `%${v % 1 ? v.toFixed(2) : v}` : 'sabit';
  return `Kombinasyon indirimi — ${b.name} (${how})`;
}

/** Teklifte kayıtlı kombinasyon indirimi. */
export interface RecordedDiscount {
  amount: number;
  label?: string | null;
}

/**
 * Teklif verildiği gündeki kural. Paket sonradan değişebildiği için kural, teklifle birlikte saklanan indirim satırından
 * okunur ({@link bundleLabel}).
 */
function recordedPercent(label?: string | null): number | null {
  const m = /\(%(\d+(?:\.\d+)?)\)$/.exec(label ?? '');
  return m ? Number(m[1]) : null;
}

const sum = (lines: ServiceLine[]) => round2(lines.reduce((s, l) => s + Number(l.lineTotal), 0));

/**
 * Kayıtlı indirimin hangi hizmet kalemlerine ait olduğu. Paket teklif verildikten sonra değiştiyse (bugünkü türleri
 * indirim tutarını açıklamıyorsa) bütün hizmet kalemleridir: indirim kaybolmaz, orantılı dağılır.
 */
export function discountedLines<L extends ServiceLine>(typeIds: string[] | null, serviceLines: L[], discount: RecordedDiscount): L[] {
  const members = serviceLines.filter((l) => l.serviceTypeId && typeIds?.includes(l.serviceTypeId));
  const whole = !!typeIds?.length && typeIds.every((id) => members.some((l) => l.serviceTypeId === id));
  const base = sum(members);
  const percent = recordedPercent(discount.label);
  const fits = whole && (percent == null ? base >= discount.amount : Math.abs(round2((base * percent) / 100) - discount.amount) < 0.011);
  return fits ? members : serviceLines;
}

/**
 * Onaylanmış teklifte fiyat düzeltilince indirim: müşterinin onayladığı kural sürer. Yüzde yeni toplama uygulanır, sabit
 * indirim aynı kalır (toplamı aşmaz). Paketin bugünkü hâli ya da sonradan açılan paketler karışmaz.
 */
export function keptDiscount(oldLines: ServiceLine[], newLines: ServiceLine[], discount: RecordedDiscount): number {
  const before = sum(oldLines);
  const after = sum(newLines);
  if (before === after) return discount.amount;
  const percent = recordedPercent(discount.label);
  if (percent == null) return round2(Math.min(after, discount.amount));
  const exact = Math.abs(round2((before * percent) / 100) - discount.amount) < 0.011;
  return round2(exact ? (after * percent) / 100 : before > 0 ? (discount.amount * after) / before : 0);
}

/** İndirimi kalemlere tutarlarıyla orantılı paylaştırır; kuruş farkı en büyük kaleme yazılır (bedelsiz kalem indirim taşıyamaz). */
export function shareDiscount(lines: { id: string; amount: number }[], discount: number): Map<string, number> {
  const out = new Map<string, number>();
  if (!(discount > 0) || !lines.length) return out;
  const base = lines.reduce((s, l) => s + l.amount, 0);
  const biggest = lines.reduce((a, b) => (b.amount > a.amount ? b : a));
  let left = discount;
  for (const l of lines) {
    if (l === biggest) continue;
    const share = round2((discount * l.amount) / (base || 1));
    out.set(l.id, share);
    left = round2(left - share);
  }
  return out.set(biggest.id, left);
}
