import { api } from './client';
import type { Customer } from '../types';

export type ChequeKind = 'cheque' | 'note';
export type ChequeStatus = 'in_portfolio' | 'collected' | 'endorsed' | 'bounced';

export const CHEQUE_STATUS_LABELS: Record<ChequeStatus, string> = {
  in_portfolio: 'Portföyde',
  collected: 'Tahsil edildi',
  endorsed: 'Ciro edildi',
  bounced: 'Karşılıksız',
};

export interface Cheque {
  id: string;
  customerId: string;
  customer?: Customer;
  kind: ChequeKind;
  serialNo: string;
  bankName?: string | null;
  drawer?: string | null;
  amount: number | string;
  receivedDate: string;
  dueDate: string;
  status: ChequeStatus;
  statusDate?: string | null;
  endorsedTo?: string | null;
  note?: string | null;
}

export interface CreateChequeInput {
  customerId: string;
  kind: ChequeKind;
  serialNo: string;
  bankName?: string;
  drawer?: string;
  amount: number;
  receivedDate?: string;
  dueDate: string;
  note?: string;
}

export interface ChequeSummary {
  byStatus: Record<ChequeStatus, { count: number; amount: number }>;
  portfolioAmount: number;
  overdue: { count: number; amount: number };
  dueSoon: { count: number; amount: number };
}

export interface ChequeList {
  items: Cheque[];
  meta: { total: number; page: number; limit: number; pageCount: number };
}

export async function fetchCheques(params: { status?: ChequeStatus; overdue?: boolean; page?: number; limit?: number; search?: string }): Promise<ChequeList> {
  const { data } = await api.get<ChequeList>('/cheques', {
    params: { ...params, overdue: params.overdue ? 'true' : undefined },
  });
  return data;
}

export async function fetchChequeSummary(): Promise<ChequeSummary> {
  const { data } = await api.get<ChequeSummary>('/cheques/summary');
  return data;
}

export async function createCheque(input: CreateChequeInput): Promise<Cheque> {
  const { data } = await api.post<Cheque>('/cheques', input);
  return data;
}

export async function setChequeStatus(
  id: string,
  input: { status: ChequeStatus; endorsedTo?: string; date?: string; note?: string },
): Promise<Cheque> {
  const { data } = await api.patch<Cheque>(`/cheques/${id}/status`, input);
  return data;
}

export async function deleteCheque(id: string): Promise<void> {
  await api.delete(`/cheques/${id}`);
}
