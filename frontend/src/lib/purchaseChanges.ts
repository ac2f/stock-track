import { changedDay } from './format';
import type { PurchaseOrder, UpdatePurchaseInput } from '../api/purchases.api';

/** Düzeltme formundan yalnız değişen alanlar; hiçbiri değişmediyse null (gönderilecek bir şey yok). */
export function purchaseChanges(
  order: Pick<PurchaseOrder, 'supplierId' | 'purchaseDate' | 'note' | 'items'>,
  form: { supplierId: string; day: string; note: string; prices: Record<string, string>; quantities: Record<string, string> },
): UpdatePurchaseInput | null {
  const out: UpdatePurchaseInput = {};
  if (form.supplierId && form.supplierId !== order.supplierId) out.supplierId = form.supplierId;
  const day = changedDay(order.purchaseDate, form.day);
  if (day) out.purchaseDate = day;
  // Boşaltılan not boş metin gider: gönderilmezse eskisi kalırdı.
  if (form.note.trim() !== (order.note ?? '').trim()) out.note = form.note.trim();
  const changed = (typed: string | undefined, now: number) => {
    const n = Math.round(Number(typed) * 100) / 100;
    return typed?.trim() && n !== Number(now) ? n : undefined;
  };
  const items = order.items.flatMap((i) => {
    const unitPrice = changed(form.prices[i.id], i.unitPrice);
    const quantity = changed(form.quantities[i.id], i.quantity);
    if (unitPrice === undefined && quantity === undefined) return [];
    return [{ id: i.id, ...(unitPrice !== undefined && { unitPrice }), ...(quantity !== undefined && { quantity }) }];
  });
  if (items.length) out.items = items;
  return Object.keys(out).length ? out : null;
}
