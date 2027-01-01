/** Müşterinin malının satışında sahibine yazılacak pay (sunucudaki sale-calc ile aynı kural). */
export interface OwnerShareLine {
  ownerCustomerId?: string;
  ownerSettlement?: 'manual_amount' | 'commission_percent';
  ownerAmount?: number;
  commissionPercent?: number;
}

export const clampPercent = (v: unknown): number => Math.min(100, Math.max(0, Number(v) || 0));

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function ownerShare(it: OwnerShareLine, lineTotal: number): number {
  if (!it.ownerCustomerId) return 0;
  if (it.ownerSettlement === 'manual_amount') return round2(Math.max(0, Number(it.ownerAmount) || 0));
  return round2(lineTotal * (1 - clampPercent(it.commissionPercent) / 100));
}
