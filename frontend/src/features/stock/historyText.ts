import type { StockHistoryRow } from '../../api/stock.api';
import { formatNumber } from '../../lib/format';

/** Satırın ölçü ve miktar yazısı: "1000×600 mm · 2 adet", "2,5 m · 3 adet", "−4 adet". */
export function historyAmount(r: Pick<StockHistoryRow, 'kind' | 'quantity' | 'unit' | 'widthMm' | 'heightMm' | 'lengthM'>): string {
  const size =
    r.widthMm && r.heightMm ? `${formatNumber(r.widthMm)}×${formatNumber(r.heightMm)} mm` : r.lengthM ? `${formatNumber(r.lengthM)} m` : '';
  const unit = r.kind === 'in' && r.unit === 'adet' && size ? 'tabaka' : r.unit ?? 'adet';
  return [size, `${formatNumber(r.quantity)} ${unit}`].filter(Boolean).join(' · ');
}

/** Satıra dokununca açılacak yer; yoksa null. */
export function historyLink(
  r: Pick<StockHistoryRow, 'quoteNo' | 'refType' | 'refId' | 'day' | 'customer' | 'kind'>,
  can: (module: 'quotes' | 'processing' | 'purchases' | 'customers') => boolean,
): string | null {
  if (r.quoteNo && can('quotes')) return `/quotes?q=${encodeURIComponent(r.quoteNo)}`;
  if (r.refType === 'processing_job' && r.refId && can('processing')) return `/is/${r.refId}`;
  if (r.refType === 'purchase' && can('purchases')) return `/purchases?day=${r.day}`;
  if (r.kind === 'sold' && r.customer && can('customers')) return `/customers?q=${encodeURIComponent(r.customer)}`;
  return null;
}

/** Sıralı satırları güne göre böler. */
export function byDay<T extends { day: string }>(rows: T[]): { day: string; rows: T[] }[] {
  const out: { day: string; rows: T[] }[] = [];
  for (const r of rows) {
    if (out[out.length - 1]?.day !== r.day) out.push({ day: r.day, rows: [] });
    out[out.length - 1].rows.push(r);
  }
  return out;
}
