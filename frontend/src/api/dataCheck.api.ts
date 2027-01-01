import { api } from './client';

/** Eski sürümlerin hatalarından kalmış olabilecek tutarsızlıklar (backend: reports/services/data-check.service.ts). */
export interface DataCheck {
  bank: { id: string; day: string; amount: number; currency: string; description: string }[];
  balances: { customerId: string; name: string; currency?: string; stored: number; ledger: number }[];
  warehouse: { plateId: string; name: string; inWarehouses: number; inStock: number }[];
  nameless: { plateId: string; name: string; sku: string | null; quantity: number }[];
  metres: { jobId: string; title: string | null; customer: string | null; plateName: string; day: string; consumed: number; needed: number; missing: number }[];
  /** Biçimlenemeyen telefon, IBAN ve vergi no. */
  formats: { kind: 'customer' | 'supplier' | 'bank' | 'business'; id: string; name: string; field: string; value: string }[];
  traces: { notices: number; addresses: number; proofs: number; answers: number; notifications: number };
}

export async function fetchDataCheck(): Promise<DataCheck> {
  const { data } = await api.get<DataCheck>('/data-check');
  return data;
}

export async function releaseBankRows(ids: string[]): Promise<{ released: number }> {
  const { data } = await api.post<{ released: number }>('/data-check/release-bank', { ids });
  return data;
}

export async function eraseCustomerTraces(): Promise<DataCheck['traces']> {
  const { data } = await api.post<DataCheck['traces']>('/data-check/erase-traces');
  return data;
}
