import type { OwnerEntry, OwnerStock } from '../api/stock.api';
import { formatNumber } from './format';

/** Ebat uygulamanın öteki yerlerindeki gibi noktasız yazılır (2050×3050). */
const mm = (n: number) => String(Math.round(n));
const size = (w: number, h: number) => `${mm(w)}×${mm(h)} mm`;

/** "2 tabaka · 2050×3050 mm" ya da "7 adet". */
export function stockText(s: Pick<OwnerStock, 'isSheet' | 'quantity' | 'unit' | 'widthMm' | 'heightMm'>): string {
  if (!s.isSheet) return `${formatNumber(s.quantity)} ${s.unit}`;
  return `${formatNumber(s.quantity)} tabaka · ${size(s.widthMm, s.heightMm)}`;
}

/** Ne kadar geldi ya da düştü: "5 tabaka geldi" için "+5 tabaka", kesimde "boydan 1525 mm". */
export function amountText(e: OwnerEntry): string {
  if (!e.isSheet) return `${e.quantity > 0 ? '+' : '−'}${formatNumber(Math.abs(e.quantity))} ${e.unit}`;
  const cut = [e.cutWidthMm ? `enden ${mm(e.cutWidthMm)} mm` : '', e.cutHeightMm ? `boydan ${mm(e.cutHeightMm)} mm` : ''].filter(Boolean).join(', ');
  if (cut) return cut;
  return `${e.quantity > 0 ? '+' : '−'}${formatNumber(Math.abs(e.quantity))} tabaka`;
}

/** Hareketten sonra o maldan kalan. */
export function leftText(e: OwnerEntry): string {
  if (!e.leftQuantity) return 'kalan: bitti';
  if (!e.isSheet) return `kalan: ${formatNumber(e.leftQuantity)} ${e.unit}`;
  // Gelen tabakada bu, geldiği ebattır.
  return `${e.quantity > 0 ? '' : 'kalan: '}${size(e.leftWidthMm, e.leftHeightMm)}`;
}

/** Seçilen kalan malın hareketleri; seçim yoksa hepsi. */
export function entriesOf(entries: OwnerEntry[], plateIds: string[] | null): OwnerEntry[] {
  if (!plateIds) return entries;
  const ids = new Set(plateIds);
  return entries.filter((e) => e.plateIds.some((id) => ids.has(id)));
}

const MAX_LINES = 30;

/** WhatsApp'a yazılacak metin: yalnız elde kalan mal (tutar yok). Uzun listede kalanı sayıyla söylenir. */
export function ownerSummaryText(name: string, remaining: OwnerStock[]): string {
  if (!remaining.length) return `Merhaba ${name}, bizde malzemeniz kalmadı.`;
  const lines = remaining.slice(0, MAX_LINES).map((r) => `• ${r.name}: ${stockText(r)}`);
  const rest = remaining.length - lines.length;
  return [`Merhaba ${name}, bizde duran malzemeniz:`, ...lines, ...(rest ? [`… ve ${rest} kalem daha`] : [])].join('\n');
}
