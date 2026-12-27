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

export interface SupplierPayment {
  id: string;
  amount: number;
  currency: string;
  paidOn: string;
  note?: string | null;
}

export async function fetchSupplierPayments(supplierId: string): Promise<SupplierPayment[]> {
  const { data } = await api.get<SupplierPayment[]>(`/suppliers/${supplierId}/payments`);
  return data;
}

export async function addSupplierPayment(
  supplierId: string,
  input: { amount: number; currency?: string; paidOn?: string; note?: string },
): Promise<SupplierPayment> {
  const { data } = await api.post<SupplierPayment>(`/suppliers/${supplierId}/payments`, input);
  return data;
}

export async function deleteSupplierPayment(supplierId: string, id: string): Promise<void> {
  await api.delete(`/suppliers/${supplierId}/payments/${id}`);
}
