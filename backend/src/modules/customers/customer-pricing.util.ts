/**
 * Müşteri grupları (fiyat listeleri) ve sadakat (ciro) indirimi — saf hesap.
 * Toplam indirim = (müşteriye özel % ya da grubun %'si) + ulaşılan sadakat kademesinin %'si; en çok %60.
 */
export const CUSTOMER_SEGMENTS = ['retail', 'wholesale', 'dealer', 'corporate'] as const;
export type CustomerSegment = (typeof CUSTOMER_SEGMENTS)[number];

export const SEGMENT_LABELS: Record<CustomerSegment, string> = {
  retail: 'Perakende',
  wholesale: 'Toptan',
  dealer: 'Bayi',
  corporate: 'Kurumsal',
};

export interface LoyaltyTier {
  name: string;
  /** Son 12 aydaki ciro eşiği (baz para). */
  minTurnover: number;
  discountPercent: number;
}

export interface CustomerPricingSettings {
  segmentDiscounts: Partial<Record<CustomerSegment, number>>;
  loyaltyTiers: LoyaltyTier[];
}

export const MAX_TOTAL_DISCOUNT = 60;

export interface PricingProfile {
  segment: CustomerSegment | null;
  segmentLabel: string | null;
  /** Liste indirimi: özel % varsa o, yoksa grubun %'si. */
  listPercent: number;
  listSource: 'custom' | 'segment' | null;
  turnover12m: number;
  tier: LoyaltyTier | null;
  nextTier: (LoyaltyTier & { remaining: number }) | null;
  totalPercent: number;
}

const clampPct = (n: unknown) => {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 ? Math.min(MAX_TOTAL_DISCOUNT, Math.round(v * 100) / 100) : 0;
};

/** Ayarlardaki kademeleri temizler: geçerli olanlar, eşiğe göre artan. */
export function normalizeTiers(tiers: unknown): LoyaltyTier[] {
  if (!Array.isArray(tiers)) return [];
  return tiers
    .map((t) => ({
      name: String((t as LoyaltyTier)?.name ?? '').trim().slice(0, 40),
      minTurnover: Math.max(0, Number((t as LoyaltyTier)?.minTurnover) || 0),
      discountPercent: clampPct((t as LoyaltyTier)?.discountPercent),
    }))
    .filter((t) => t.name && t.minTurnover > 0 && t.discountPercent > 0)
    .sort((a, b) => a.minTurnover - b.minTurnover)
    .slice(0, 8);
}

export function normalizeSegmentDiscounts(v: unknown): Partial<Record<CustomerSegment, number>> {
  const out: Partial<Record<CustomerSegment, number>> = {};
  const src = (v ?? {}) as Record<string, unknown>;
  for (const k of CUSTOMER_SEGMENTS) {
    const pct = clampPct(src[k]);
    if (pct > 0) out[k] = pct;
  }
  return out;
}

export function pricingProfile(input: {
  segment?: string | null;
  customPercent?: number | null;
  settings: CustomerPricingSettings;
  turnover12m: number;
}): PricingProfile {
  const segment = (CUSTOMER_SEGMENTS as readonly string[]).includes(input.segment ?? '')
    ? (input.segment as CustomerSegment)
    : null;
  const custom = input.customPercent != null ? clampPct(input.customPercent) : null;
  const segPct = segment ? clampPct(input.settings.segmentDiscounts[segment]) : 0;
  const listPercent = custom != null ? custom : segPct;
  const listSource = custom != null ? 'custom' : segPct > 0 ? 'segment' : null;
  const tiers = normalizeTiers(input.settings.loyaltyTiers);
  const turnover = Math.max(0, Number(input.turnover12m) || 0);
  let tier: LoyaltyTier | null = null;
  let next: LoyaltyTier | null = null;
  for (const t of tiers) {
    if (turnover >= t.minTurnover) tier = t;
    else if (!next) next = t;
  }
  return {
    segment,
    segmentLabel: segment ? SEGMENT_LABELS[segment] : null,
    listPercent,
    listSource,
    turnover12m: Math.round(turnover * 100) / 100,
    tier,
    nextTier: next ? { ...next, remaining: Math.round((next.minTurnover - turnover) * 100) / 100 } : null,
    totalPercent: Math.min(MAX_TOTAL_DISCOUNT, Math.round((listPercent + (tier?.discountPercent ?? 0)) * 100) / 100),
  };
}
