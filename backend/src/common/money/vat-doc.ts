import {
  computeVatDocument,
  fromKurus,
  mulDivRound,
  toKurus,
  VatBreakdownRow,
  VatDocResult,
  VatLineInput,
  VatMode,
} from './vat-calc';

/** İşletmenin KDV ayarı (belge hesabına girdi). */
export interface VatConfig {
  enabled: boolean;
  defaultRate: number;
  priceMode: Exclude<VatMode, 'none'>;
}

/**
 * Belgenin KDV hesabı; İŞLETMEDE KDV KAPALIYSA `null` döner ve çağıran eski (KDV'siz) hesabını AYNEN
 * kullanır — geriye uyumun tek kapısı burasıdır. Oranı verilmemiş kalem işletmenin varsayılan oranını alır.
 */
export function resolveDocumentVat(
  cfg: VatConfig,
  requestedMode: string | null | undefined,
  lines: VatLineInput[],
  discount = 0,
): VatDocResult | null {
  // 'none': belgede KDV bilinçli olarak yok (ör. KDV'siz dönemde açılmış teklifin satışa dönüşmesi).
  if (!cfg.enabled || requestedMode === 'none') return null;
  const mode: Exclude<VatMode, 'none'> =
    requestedMode === 'included' || requestedMode === 'excluded' ? requestedMode : cfg.priceMode;
  return computeVatDocument(
    mode,
    lines.map((l) => ({ ...l, vatRate: l.vatRate ?? cfg.defaultRate })),
    discount,
  );
}

/** Saklanmış kalemlerden (vatRate/netAmount/vatAmount/withholdingTenths) belgenin KDV dökümünü kurar. */
export function vatBreakdownOf(
  items: {
    vatRate?: number | string | null;
    netAmount?: number | string | null;
    vatAmount?: number | string | null;
    withholdingTenths?: number | string | null;
  }[],
): VatBreakdownRow[] {
  const byRate = new Map<number, { net: number; vat: number; wh: number }>();
  for (const it of items) {
    if (it.vatRate == null || it.netAmount == null) continue;
    const rate = Number(it.vatRate);
    const vat = toKurus(Number(it.vatAmount ?? 0));
    const row = byRate.get(rate) ?? { net: 0, vat: 0, wh: 0 };
    row.net += toKurus(Number(it.netAmount));
    row.vat += vat;
    const tenths = Number(it.withholdingTenths ?? 0);
    row.wh += tenths > 0 ? mulDivRound(vat, tenths, 10) : 0;
    byRate.set(rate, row);
  }
  return [...byRate.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([vatRate, r]) => ({
      vatRate,
      net: fromKurus(r.net),
      vat: fromKurus(r.vat),
      withholding: fromKurus(r.wh),
    }));
}
