import type { QuoteItem } from '../types';
import { formatDate, formatMoney, formatNumber } from './format';
import { UNIT_LABEL } from './quoteCalc';

/** Teklifin bir hâli: müşterinin gördüğü alanlar. */
export interface QuoteState {
  total: number | string;
  /** Toplam fiyatlı: kalem fiyatı müşteriye gösterilmez, fark sayılmaz. */
  totalOnly?: boolean;
  currency: string;
  items: QuoteItem[];
  note?: string | null;
  validUntil?: string | null;
  discountAmount?: number | string | null;
  vatTotal?: number | string | null;
  buyerCustomerId?: string | null;
}

const num = (v: unknown) => Number(v) || 0;
export const lineName = (it: QuoteItem) => it.displayName || it.itemName || 'Kalem';

/** Kalemin ölçüsü: "2 × 1000×2000 mm", "2,5 m", "3 adet". */
export function lineSize(it: Pick<QuoteItem, 'billingUnit' | 'widthMm' | 'heightMm' | 'lengthMeters' | 'durationMinutes' | 'quantity' | 'lineKind'>): string {
  const unit = it.billingUnit ?? 'piece';
  const q = num(it.quantity);
  const times = q !== 1 ? `${formatNumber(q)} × ` : '';
  if (it.lineKind !== 'service') {
    if (unit === 'area' && it.widthMm && it.heightMm) return `${times}${Number(it.widthMm)}×${Number(it.heightMm)} mm`;
    if (unit === 'length' && it.lengthMeters) return `${times}${formatNumber(it.lengthMeters)} m`;
    if (unit === 'time' && it.durationMinutes) return `${times}${formatNumber(it.durationMinutes)} dk`;
  }
  return `${formatNumber(q)} ${UNIT_LABEL[unit]}`;
}

/** Kalan kalemleri verilen ölçüte göre eşler; eşleşenler listelerden çıkar. */
function pair(a: QuoteItem[], b: QuoteItem[], key: (it: QuoteItem) => string): [QuoteItem, QuoteItem][] {
  const out: [QuoteItem, QuoteItem][] = [];
  for (const old of [...a]) {
    const i = b.findIndex((x) => key(x) === key(old));
    if (i < 0) continue;
    out.push([old, b[i]]);
    b.splice(i, 1);
    a.splice(a.indexOf(old), 1);
  }
  return out;
}

/** İki hâl arasındaki fark, müşteriyle konuşulacak cümlelerle; son satır toplamdır. */
export function quoteDiff(a: QuoteState, b: QuoteState): string[] {
  const out: string[] = [];
  const money = (x: number, y: number) => `${formatMoney(x, a.currency)} → ${formatMoney(y, b.currency)}`;
  const moneyDiffers = (x: unknown, y: unknown) => num(x) !== num(y) || (a.currency !== b.currency && num(y) !== 0);
  const shares = !!a.totalOnly || !!b.totalOnly;
  const describe = (x: QuoteItem, y: QuoteItem) =>
    [
      lineSize(x) !== lineSize(y) && `${lineSize(x)} → ${lineSize(y)}`,
      !shares && num(x.unitPrice) !== num(y.unitPrice) && `birim ${formatMoney(num(x.unitPrice), a.currency, 4)} → ${formatMoney(num(y.unitPrice), b.currency, 4)}`,
      (x.description || '') !== (y.description || '') && 'açıklama değişti',
    ].filter(Boolean);

  if ((a.buyerCustomerId ?? null) !== (b.buyerCustomerId ?? null)) out.push('Müşteri değişti');
  if (!!a.totalOnly !== !!b.totalOnly) out.push(b.totalOnly ? 'Kalem fiyatları yerine toplam fiyat' : 'Toplam fiyat yerine kalem fiyatları');

  const olds = [...a.items];
  const news = [...b.items];
  const kindName = (it: QuoteItem) => `${it.lineKind}|${lineName(it)}`;
  // Önce hiç değişmeyenler ayrılır, yoksa aynı adlı kalemler yanlış eşleşir.
  pair(olds, news, (it) => [kindName(it), lineSize(it), shares ? 0 : num(it.unitPrice), it.description || ''].join('|'));
  // Aynı stok kalemi, adı sonradan değişmiş olsa da aynı kalemdir (şimdiki hâl güncel adı gösterir).
  const same = [...pair(olds, news, kindName), ...pair(olds, news, (it) => (it.plateId ? `${it.lineKind}|${it.plateId}` : `${it.lineKind}|${it.id}|${lineName(it)}`))];
  for (const [x, y] of same) {
    const parts = describe(x, y);
    if (parts.length) out.push(`${lineName(y)}: ${parts.join(', ')}`);
  }
  // Ölçüsü aynı kalıp adı değişen kalem: malzeme ya da seçenek değişmiştir.
  for (const [x, y] of pair(olds, news, (it) => `${it.lineKind}|${lineSize(it)}`)) {
    out.push([`${lineName(x)} yerine ${lineName(y)}`, ...describe(x, y)].join(', '));
  }
  for (const x of olds) out.push(`${lineName(x)} çıkarıldı`);
  for (const y of news) out.push(`${lineName(y)} eklendi`);

  if (moneyDiffers(a.discountAmount, b.discountAmount)) out.push(`İndirim ${money(num(a.discountAmount), num(b.discountAmount))}`);
  if (moneyDiffers(a.vatTotal, b.vatTotal)) out.push(`KDV ${money(num(a.vatTotal), num(b.vatTotal))}`);
  const until = (v?: string | null) => formatDate(v, 'yok');
  if (until(a.validUntil) !== until(b.validUntil)) out.push(`Geçerlilik ${until(a.validUntil)} → ${until(b.validUntil)}`);
  if ((a.note || '') !== (b.note || '')) out.push('Not değişti');
  if (moneyDiffers(a.total, b.total)) out.push(`Toplam ${money(num(a.total), num(b.total))}`);
  return out;
}

/**
 * Hangi hâl onaylandı? Onaydan sonraki fiyat düzeltmesi yeni hâl açar ama onay anı aynı kalır: aynı anı taşıyan en eski
 * hâl onaylanandır. Onayı geri alınmış teklifte onaylanan hâl yoktur.
 */
export function acceptedVersion(
  current: number,
  acceptedAt: string | null | undefined,
  accepted: boolean,
  versions: { version: number; acceptedAt: string | null }[],
): number | null {
  if (!accepted) return null;
  const same = versions.filter((v) => acceptedAt && v.acceptedAt === acceptedAt).map((v) => v.version);
  return Math.min(current, ...same);
}
