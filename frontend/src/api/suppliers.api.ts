import { api } from './client';

export interface Supplier {
  id: string;
  name: string;
  contactName?: string;
  phone?: string;
  email?: string;
  address?: string;
  taxNumber?: string;
  notes?: string;
  isActive: boolean;
}

export interface SupplierInput {
  name: string;
  contactName?: string;
  phone?: string;
  email?: string;
  address?: string;
  taxNumber?: string;
  notes?: string;
  isActive?: boolean;
}

export async function fetchSuppliers(search?: string): Promise<Supplier[]> {
  const { data } = await api.get<Supplier[]>('/suppliers', {
    params: search ? { search } : undefined,
  });
  return data;
}

export async function createSupplier(input: SupplierInput): Promise<Supplier> {
  const { data } = await api.post<Supplier>('/suppliers', input);
  return data;
}

export async function updateSupplier(
  id: string,
  input: Partial<SupplierInput>,
): Promise<Supplier> {
  const { data } = await api.patch<Supplier>(`/suppliers/${id}`, input);
  return data;
}

export async function deleteSupplier(id: string): Promise<void> {
  await api.delete(`/suppliers/${id}`);
}

export interface SupplierBalance {
  currency: string;
  /** Kalan borç; eksi ise fazla ödenmiştir. */
  balance: number;
  nextDue: { date: string; amount: number } | null;
}

/** Borcu ya da ödemesi olan tedarikçilerin hesabı (satın alma yetkisiyle). */
export async function fetchSupplierAccounts(): Promise<{ supplierId: string; balances: SupplierBalance[] }[]> {
  const { data } = await api.get<{ supplierId: string; balances: SupplierBalance[] }[]>('/suppliers/accounts');
  return data;
}

export interface SupplierStatementRow {
  id: string;
  kind: 'opening' | 'purchase' | 'payment';
  day: string;
  currency: string;
  amount: number;
  onCredit?: boolean;
  dueDate?: string | null;
  note: string | null;
  /** Bu satırdan sonra kalan borç (kendi para biriminde). */
  balance: number;
}

/** Tedarikçi ekstresi, en yeni üstte. */
export async function fetchSupplierStatement(supplierId: string): Promise<SupplierStatementRow[]> {
  const { data } = await api.get<SupplierStatementRow[]>(`/suppliers/${supplierId}/statement`);
  return data;
}

export interface SupplierEntryInput {
  amount: number;
  currency?: string;
  paidOn?: string;
  note?: string;
}

/** `opening`: programa geçmeden önceki borç; `payments`: tedarikçiye ödeme. */
export async function addSupplierEntry(supplierId: string, kind: 'payments' | 'opening', input: SupplierEntryInput): Promise<void> {
  await api.post(`/suppliers/${supplierId}/${kind}`, input);
}

export async function deleteSupplierPayment(supplierId: string, id: string): Promise<void> {
  await api.delete(`/suppliers/${supplierId}/payments/${id}`);
}
