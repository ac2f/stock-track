import { changedDay } from './format';
import { lineUnitPrice } from './lineUnitPrice';
import type { PurchaseOrder, UpdatePurchaseInput } from '../api/purchases.api';

/** Düzeltme formundan yalnız değişen alanlar; hiçbiri değişmediyse null (gönderilecek bir şey yok). */
export function purchaseChanges(
  order: Pick<PurchaseOrder, 'supplierId' | 'purchaseDate' | 'note' | 'items' | 'onCredit' | 'paymentTermDays'>,
  form: { supplierId: string; day: string; onCredit?: boolean; term?: string; note: string; prices: Record<string, string>; quantities: Record<string, string> },
): UpdatePurchaseInput | null {
  const out: UpdatePurchaseInput = {};
  if (form.supplierId && form.supplierId !== order.supplierId) out.supplierId = form.supplierId;
  const day = changedDay(order.purchaseDate, form.day);
  if (day) out.purchaseDate = day;
  if (form.onCredit !== undefined && form.onCredit !== !!order.onCredit) out.onCredit = form.onCredit;
  // Vade yalnız borçta sorulur (peşin alımda duran vade ayardan gelir, sayılmaz); boşaltılan vade 0 gider (kaldırılır).
  const term = Math.round(Number(form.term || 0));
  if (form.onCredit && form.term !== undefined && term !== (order.onCredit ? order.paymentTermDays ?? 0 : 0)) out.paymentTermDays = term;
  // Boşaltılan not boş metin gider: gönderilmezse eskisi kalırdı.
  if (form.note.trim() !== (order.note ?? '').trim()) out.note = form.note.trim();
  const changed = (typed: string | undefined, now: number, digits: number) => {
    const n = Math.round(Number(typed) * 10 ** digits) / 10 ** digits;
    return typed?.trim() && n !== Number(now) ? n : undefined;
  };
  const items = order.items.flatMap((i) => {
    const unitPrice = changed(form.prices[i.id], lineUnitPrice(i), 6);
    const quantity = changed(form.quantities[i.id], i.quantity, 2);
    if (unitPrice === undefined && quantity === undefined) return [];
    return [{ id: i.id, ...(unitPrice !== undefined && { unitPrice }), ...(quantity !== undefined && { quantity }) }];
  });
  if (items.length) out.items = items;
  return Object.keys(out).length ? out : null;
}
