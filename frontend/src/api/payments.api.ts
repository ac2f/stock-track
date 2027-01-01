import type { AllocationRequest } from '../lib/money';
import { api } from './client';
import type {
  LegacyDebtClose,
  Paginated,
  Payment,
  PaymentDirection,
  PaymentMethod,
} from '../types';

export interface CreatePaymentInput {
  amount: number;
  /** KDV'li tahsilat oranı (yüzde): bakiyeden KDV hariç kısım düşer. */
  vatRate?: number;
  method: PaymentMethod;
  direction?: PaymentDirection;
  currency?: string;
  paymentDate?: string;
  receivedById?: string; // nakit → çalışan
  bankAccountId?: string; // havale → banka hesabı
  cardBusinessName?: string; // kart → işletme/POS adı
  referenceNo?: string;
  note?: string;
  closeDebt?: boolean; // tahsilattan sonra kalan borcu indirimle kapat
  /** Borç kapatmada ekranda görülen bakiye: bu arada değiştiyse sunucu kapatmaz, yeni bakiyeyi söyler. */
  expectedBalance?: number;
  /** Ekranda görülen, TRY dışındaki bakiyeler. */
  expectedOther?: Record<string, number>;
  /** Paranın borçlara dağılımı (ekranda görülen). */
  allocations?: AllocationRequest[];
}

export interface CustomerPaymentFilters {
  method?: PaymentMethod;
  from?: string; // YYYY-MM-DD (dahil)
  to?: string; // YYYY-MM-DD (günün tamamı dahil)
  page?: number;
  limit?: number;
}

/** Müşterinin ödeme geçmişi — yöntem/tarih süzgeci ve sayfalama sunucuda. */
export async function fetchPayments(
  customerId: string,
  filters: CustomerPaymentFilters = {},
): Promise<Paginated<Payment>> {
  const { data } = await api.get<Paginated<Payment>>(
    `/customers/${customerId}/payments`,
    { params: { page: 1, limit: 20, ...filters } },
  );
  return data;
}

export async function createPayment(
  customerId: string,
  input: CreatePaymentInput,
): Promise<{ payment: Payment; currentBalance: number; balances?: Record<string, number> }> {
  const { data } = await api.post<{ payment: Payment; currentBalance: number; balances?: Record<string, number> }>(
    `/customers/${customerId}/payments`,
    input,
  );
  return data;
}

export interface UpdatePaymentInput {
  amount?: number;
  /** KDV'li tahsilat oranı (yüzde): bakiyeden KDV hariç kısım düşer; 0 → KDV'siz yapar. */
  vatRate?: number;
  method?: PaymentMethod;
  paymentDate?: string;
  receivedById?: string;
  bankAccountId?: string;
  /** null: boşaltılır. */
  cardBusinessName?: string | null;
  /** null: boşaltılır. */
  note?: string | null;
}

/** Geçmiş ödemeyi düzenle (backend yalnızca son 3 günü kabul eder). */
export async function updatePayment(
  customerId: string,
  paymentId: string,
  input: UpdatePaymentInput,
): Promise<{ payment: Payment; currentBalance: number; balances?: Record<string, number> }> {
  const { data } = await api.patch<{ payment: Payment; currentBalance: number; balances?: Record<string, number> }>(
    `/customers/${customerId}/payments/${paymentId}`,
    input,
  );
  return data;
}

/** Geçmiş ödemeyi sil (backend yalnızca son 3 günü kabul eder). */
export async function deletePayment(
  customerId: string,
  paymentId: string,
): Promise<{ currentBalance: number; balances?: Record<string, number> }> {
  const { data } = await api.delete<{ currentBalance: number; balances?: Record<string, number> }>(
    `/customers/${customerId}/payments/${paymentId}`,
  );
  return data;
}

// ── Uyumluluk: eski "borç kapatma" hareketlerini gerçek ödemeye çevirme ──
export async function fetchLegacyDebtClosings(): Promise<LegacyDebtClose[]> {
  const { data } = await api.get<LegacyDebtClose[]>(
    '/payments/legacy-debt-closings',
  );
  return data;
}

export interface ConvertLegacyDebtCloseInput {
  method: PaymentMethod;
  paymentDate?: string;
  receivedById?: string;
  bankAccountId?: string;
  cardBusinessName?: string;
  note?: string;
}

export async function convertLegacyDebtClosing(
  ledgerEntryId: string,
  input: ConvertLegacyDebtCloseInput,
): Promise<Payment> {
  const { data } = await api.post<Payment>(
    `/payments/legacy-debt-closings/${ledgerEntryId}/convert`,
    input,
  );
  return data;
}

// ── Çalışan kasası / çapraz-müşteri ödeme sorgusu (#4, #5) ──
export interface CashCollection {
  employeeId: string;
  employeeName: string;
  count: number;
  /** TRY nakit; dövizli nakit `totals` içinde ayrı. */
  total: number;
  totals?: Record<string, number>;
}

export async function fetchCashCollections(): Promise<CashCollection[]> {
  const { data } = await api.get<CashCollection[]>('/payments/cash-collections');
  return data;
}

/** `seen`: ekranda görülen tahsilat sayısı ve toplamı; arada değiştiyse sunucu kapatmaz (409). */
export async function settleEmployeeCash(
  receivedById: string,
  seen: { count: number; total: number },
): Promise<{ settledCount: number; settledTotal: number }> {
  const { data } = await api.post<{ settledCount: number; settledTotal: number }>(
    '/payments/settle',
    { receivedById, expectedCount: seen.count, expectedTotal: seen.total },
  );
  return data;
}

export interface PaymentQuery {
  receivedById?: string;
  method?: PaymentMethod;
  from?: string;
  to?: string;
  settled?: boolean;
}

export async function queryPayments(
  filters: PaymentQuery,
): Promise<(Payment & { customer?: { name: string } })[]> {
  const { data } = await api.get<(Payment & { customer?: { name: string } })[]>(
    '/payments',
    { params: filters },
  );
  return data;
}
