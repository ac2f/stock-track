import { api } from './client';
import type { Paginated } from '../types';
import type { Supplier } from './suppliers.api';

export interface PurchaseItemRow {
  id: string;
  plateId: string;
  /** `deletedAt` doluysa malzemenin stoğu tükendi (stok listesinden kalktı). */
  plate?: { name: string; measurementType?: string; deletedAt?: string | null };
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface PurchaseOrder {
  id: string;
  supplier?: Supplier;
  supplierId: string;
  purchasedBy?: { fullName: string };
  warehouse?: { name: string };
  purchaseDate: string;
  currency: string;
  totalAmount: number;
  note?: string | null;
  items: PurchaseItemRow[];
}

export interface PurchaseFilters {
  supplierId?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export async function fetchPurchases(
  filters: PurchaseFilters,
): Promise<Paginated<PurchaseOrder>> {
  const { data } = await api.get<Paginated<PurchaseOrder>>('/purchases', {
    params: filters,
  });
  return data;
}

export interface PurchaseItemInput {
  plateId: string;
  quantity: number; // tabaka/adet malzemede adet; şeritte metre
  unitPrice: number;
  /** Yalnız standart ebadı bilinmeyen tabakada: alınan tabakanın eni/boyu. */
  widthMm?: number;
  heightMm?: number;
}

export interface CreatePurchaseInput {
  supplierId: string;
  warehouseId?: string;
  purchaseDate?: string; // YYYY-MM-DD; boşsa şimdi
  currency?: string;
  note?: string;
  items: PurchaseItemInput[];
}

/** Alım kaydı oluşturur; kalemler AYNI transaction'da stoğa (işletme) girer. */
export async function createPurchase(
  input: CreatePurchaseInput,
): Promise<PurchaseOrder> {
  const { data } = await api.post<PurchaseOrder>('/purchases', input);
  return data;
}

export interface UpdatePurchaseInput {
  supplierId?: string;
  purchaseDate?: string;
  /** Boş metin notu siler. */
  note?: string;
  /** `quantity` 0 kalemi alımdan çıkarır; stok aradaki fark kadar değişir. */
  items?: { id: string; unitPrice?: number; quantity?: number }[];
}

export interface PurchaseUndoPreview {
  /** Bütün mal yerinde: alım tümüyle geri alınır. */
  full: boolean;
  returnable: number;
  lines: { itemId: string; name: string; unit: 'sheet' | 'length' | 'piece'; quantity: number; returnable: number; used: string[] }[];
}

export async function fetchPurchaseUndo(id: string): Promise<PurchaseUndoPreview> {
  const { data } = await api.get<PurchaseUndoPreview>(`/purchases/${id}/undo`);
  return data;
}

/** Alımı geri alır; `expected` ekranda görülen miktardır (arada stok değiştiyse sunucu reddeder). */
export async function undoPurchase(id: string, expected: number): Promise<{ removed: boolean }> {
  const { data } = await api.post<{ removed: boolean }>(`/purchases/${id}/undo`, { expected });
  return data;
}

/** Kayıtlı alımı düzeltir (yalnız yönetici); stok yalnız miktar değişirse değişir. */
export async function updatePurchase(id: string, input: UpdatePurchaseInput): Promise<PurchaseOrder> {
  const { data } = await api.patch<PurchaseOrder>(`/purchases/${id}`, input);
  return data;
}
