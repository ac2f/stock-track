import { changedDay } from './format';
import type { PurchaseOrder, UpdatePurchaseInput } from '../api/purchases.api';

/** Düzeltme formundan yalnız değişen alanlar; hiçbiri değişmediyse null (gönderilecek bir şey yok). */
export function purchaseChanges(
  order: Pick<PurchaseOrder, 'supplierId' | 'purchaseDate' | 'note' | 'items'>,
  form: { supplierId: string; day: string; note: string; prices: Record<string, string> },
): UpdatePurchaseInput | null {
  const out: UpdatePurchaseInput = {};
  if (form.supplierId && form.supplierId !== order.supplierId) out.supplierId = form.supplierId;
  const day = changedDay(order.purchaseDate, form.day);
  if (day) out.purchaseDate = day;
  // Boşaltılan not boş metin gider: gönderilmezse eskisi kalırdı.
  if (form.note.trim() !== (order.note ?? '').trim()) out.note = form.note.trim();
  const items = order.items
    .filter((i) => form.prices[i.id]?.trim() && Number(form.prices[i.id]) !== Number(i.unitPrice))
    .map((i) => ({ id: i.id, unitPrice: Math.round(Number(form.prices[i.id]) * 100) / 100 }));
  if (items.length) out.items = items;
  return Object.keys(out).length ? out : null;
}
