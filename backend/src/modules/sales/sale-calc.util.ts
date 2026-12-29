import { roundMoney } from '../../common/utils/area.util';

/** Satış kalemi satır toplamı. */
export function lineTotalOf(quantity: number, unitPrice: number): number {
  return roundMoney(quantity * unitPrice);
}

/** Manuel yöntemde sahip payı = girilen tutar. */
export function ownerShareManual(amount: number): number {
  return roundMoney(amount);
}

/** Komisyon yönteminde sahip payı = satır × (1 − komisyon%/100). */
export function ownerShareCommission(
  lineTotal: number,
  commissionPercent: number,
): number {
  return roundMoney(lineTotal * (1 - commissionPercent / 100));
}

/** İşletme kârı = satış toplamı − sahip payı. KDV kâr değildir: `vat` varsa matrah üzerinden, KDV dahil belgede payın KDV'si de ayrılır. */
export function businessMarginOf(
  saleTotal: number,
  ownerAmount: number,
  vat?: { mode: string; netTotal: number } | null,
): number {
  if (!vat || !(saleTotal > 0)) return roundMoney(saleTotal - ownerAmount);
  return roundMoney(vat.netTotal - (vat.mode === 'included' ? (ownerAmount * vat.netTotal) / saleTotal : ownerAmount));
}

/** Satışın KDV'siz cirosu ve sahip payı, baz para biriminde (`s`: sales takma adı). `businessMarginOf` ile aynı kural. */
export const netSaleSql = (s: string) =>
  `(CASE WHEN ${s}.vat_mode IN ('included', 'excluded') AND ${s}.sale_total > 0
         THEN ${s}.base_sale_total * ${s}.net_total / ${s}.sale_total ELSE ${s}.base_sale_total END)`;
export const netOwnerSql = (s: string) =>
  `(CASE WHEN ${s}.vat_mode = 'included' AND ${s}.sale_total > 0
         THEN ${s}.base_owner_amount * ${s}.net_total / ${s}.sale_total ELSE ${s}.base_owner_amount END)`;
