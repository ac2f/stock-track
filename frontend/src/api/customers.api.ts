import type { AllocationRequest } from '../lib/money';
import { api } from './client';
import type {
  Customer,
  CustomerSegment,
  CustomerLedgerEntry,
  Paginated,
  PaymentMethod,
} from '../types';

export interface CustomerFilters {
  search?: string;
  hasDebt?: boolean;
  /** Pasife alınmışlar: 'active' gizler, 'inactive' yalnız onlar; boş = hepsi. */
  status?: 'active' | 'inactive';
  minDebt?: number;
  from?: string; // kayıt tarihi aralığı (YYYY-MM-DD)
  to?: string;
  sort?: 'name' | 'balance' | 'recent';
  page?: number;
  limit?: number;
}

export async function fetchCustomers(
  filters: CustomerFilters,
): Promise<Paginated<Customer>> {
  const { data } = await api.get<Paginated<Customer>>('/customers', {
    params: filters,
  });
  return data;
}

export interface CreateCustomerInput {
  name: string;
  companyName?: string;
  phone?: string;
  email?: string;
  address?: string;
  taxNumber?: string;
  openingBalance?: number;
  /** Varsayılan ödeme koşulu (gün); null = işletme varsayılanı. */
  paymentTermDays?: number | null;
  /** Kredi limiti; null = sınırsız. */
  creditLimit?: number | null;
  notifyEmail?: boolean;
  notifyWhatsapp?: boolean;
  segment?: CustomerSegment | null;
  discountPercent?: number | null;
}

export async function createCustomer(
  input: CreateCustomerInput,
): Promise<Customer> {
  const { data } = await api.post<Customer>('/customers', input);
  return data;
}

export async function setCustomerActive(id: string, isActive: boolean): Promise<Customer> {
  const { data } = await api.patch<Customer>(`/customers/${id}/active`, { isActive });
  return data;
}

/** Tek müşteri (güncel bakiye dahil). */
export async function fetchCustomer(id: string): Promise<Customer> {
  const { data } = await api.get<Customer>(`/customers/${id}`);
  return data;
}

/**
 * Portal erişim linki üretir (varsa yeniler): müşteri borç/ekstre görüntüleme.
 * Dönen url backend'in PORTAL_BASE_URL'ine göredir; arayüz kendi origin'iyle
 * de kurabilir: `${window.location.origin}/portal/${token}`.
 */
export async function issuePortalLink(
  id: string,
): Promise<{ token: string; url: string }> {
  const { data } = await api.post<{ token: string; url: string }>(
    `/customers/${id}/portal-token`,
  );
  return data;
}

/** Portal erişimini iptal eder (link geçersizleşir). */
export async function revokePortalLink(id: string): Promise<void> {
  await api.delete(`/customers/${id}/portal-token`);
}

type ClearableContact = 'companyName' | 'phone' | 'email' | 'address' | 'taxNumber';
/** İletişim alanlarında null: kayıtlı değer silinir (gönderilmeyen alan eski haliyle kalır). */
export type UpdateCustomerInput = Partial<Omit<CreateCustomerInput, 'openingBalance' | ClearableContact>> & {
  [K in ClearableContact]?: string | null;
};

export async function updateCustomer(
  id: string,
  input: UpdateCustomerInput,
): Promise<Customer> {
  const { data } = await api.patch<Customer>(`/customers/${id}`, input);
  return data;
}

export async function deleteCustomer(id: string): Promise<void> {
  await api.delete(`/customers/${id}`);
}

// ── #8b Cari ekstre + geçmiş tarihli borç/alacak ──
export async function fetchCustomerLedger(
  id: string,
): Promise<CustomerLedgerEntry[]> {
  const { data } = await api.get<CustomerLedgerEntry[]>(`/customers/${id}/ledger`);
  return data;
}

/** Ekstrenin kapsadığı dönem. */
export type StatementScope = 'since-settlement' | 'all' | 'custom';

export interface StatementQuery {
  /** Serbest aralık başlangıcı (YYYY-MM-DD). Verilirse scope yok sayılır. */
  from?: string;
  to?: string;
  /** Varsayılan: son borç kapatmadan bugüne. 'all' → tüm geçmiş. */
  scope?: 'since-settlement' | 'all';
  /** Verilmezse işletmenin ayarı (Ayarlar › Görünüm). */
  detail?: 'total' | 'measure' | 'full';
}

export interface CustomerStatement {
  entries: CustomerLedgerEntry[];
  /** Dönem başındaki devir bakiyesi. */
  openingBalance: number;
  closingBalance: number;
  /** Birim birim devir ve kapanış bakiyesi. */
  opening?: Record<string, number>;
  closing?: Record<string, number>;
  /** Borcun en son kapandığı (bakiyenin sıfırlandığı) an. */
  lastSettledAt: string | null;
  from: string | null;
  to: string | null;
  scope: StatementScope;
  hasEarlier: boolean;
  totalCount: number;
  /** Hareket kimliği → kalem ayrıntısı (eski sürüm arka uçta olmayabilir). */
  details?: Record<string, StatementEntryDetail>;
  /** Gün → teklif/satış grubu → malzeme türü görünümü. */
  days?: StatementDay[];
  /** Basit görünüm: gün başına bir satır. */
  daily?: StatementDailyRow[];
  detail?: 'total' | 'measure' | 'full';
  /** Borcu henüz yazılmamış açık işler (bakiyeye girmez). */
  pending?: PendingJobs;
}

export interface PendingJobs {
  total: number;
  totals?: Record<string, number>;
  rows: { id?: string; date: string; text: string; quoteNo: string | null; inProgress: boolean; amount: number; currency?: string }[];
}

export interface StatementDailyRow {
  date: string;
  currency?: string;
  workLabel: string;
  work: number;
  paidLabel: string;
  paid: number;
  discount: number;
  other: number;
  otherLabel: string;
  balance: number;
}

export interface StatementLine {
  kind: 'material' | 'processing' | 'adjust';
  group: string;
  detail: string;
  title?: string | null;
  size?: string | null;
  pieces?: number | null;
  measure?: number | null;
  unit?: string | null;
  unitPrice?: number | null;
  amount: number;
  currency: string;
  note?: string | null;
}

export interface StatementQuoteRef {
  id: string;
  quoteNo: string;
  total: number;
  currency: string;
}

export interface StatementEntryDetail {
  quote?: StatementQuoteRef | null;
  label?: string | null;
  lines: StatementLine[];
}

export interface StatementBlock {
  kind: 'quote' | 'sales' | 'entry';
  entryIds: string[];
  currency?: string;
  quote?: StatementQuoteRef | null;
  debit: number;
  credit: number;
  balanceAfter: number;
  groups: { group: string; lines: StatementLine[] }[];
}

export interface StatementDay {
  date: string;
  /** Gün sonunda bütün birimlerdeki bakiye. */
  balances: Record<string, number>;
  blocks: StatementBlock[];
}

/**
 * Dönemlenmiş cari ekstre. Varsayılan dönem, borcun en son kapandığı andan
 * bugüne — böylece ekstre kapanmış geçmişi tekrarlamaz.
 */
export async function fetchCustomerStatement(
  id: string,
  query: StatementQuery = {},
): Promise<CustomerStatement> {
  const { data } = await api.get<CustomerStatement>(
    `/customers/${id}/statement`,
    { params: query },
  );
  return data;
}

export interface LedgerEntryInput {
  entryType: 'debit' | 'credit';
  amount: number;
  currency?: string;
  occurredAt?: string;
  description?: string;
}

export async function addCustomerLedgerEntry(
  id: string,
  input: LedgerEntryInput,
): Promise<Customer> {
  const { data } = await api.post<Customer>(`/customers/${id}/ledger-entry`, input);
  return data;
}

/**
 * Yanlış girilen cari hareketini geri alır (siler) — ödeme/tahsilat, indirim
 * (borç kapatma) ve manuel hareketler için. Hareket gerçek bir ödemeye bağlıysa
 * ödemenin kendisi de silinir; borç kapatma indirimi varsa o da geri alınır.
 * Güncel bakiye yeniden hesaplanıp döner.
 */
export async function deleteCustomerLedgerEntry(
  id: string,
  entryId: string,
): Promise<{ currentBalance: number }> {
  const { data } = await api.delete<{ currentBalance: number }>(
    `/customers/${id}/ledger/${entryId}`,
  );
  return data;
}

export interface DiscountInput {
  amount: number;
  /** İndirimin düşeceği borcun birimi. */
  currency?: string;
  /** Ekranda görülen borç: bu arada değiştiyse sunucu yazmaz. */
  expectedBalance?: number;
  description?: string;
  occurredAt?: string;
}

/** #5 İndirim (borç kapatma/yuvarlama) — ekstrede "İndirim" olarak görünür. */
export async function applyCustomerDiscount(
  id: string,
  input: DiscountInput,
): Promise<Customer> {
  const { data } = await api.post<Customer>(`/customers/${id}/discount`, input);
  return data;
}

export interface SettleDebtInput {
  paidAmount: number;
  /** Alınan paranın birimi. */
  currency?: string;
  allocations?: AllocationRequest[];
  /** Ekranda görülen, TRY dışındaki bakiyeler. */
  expectedOther?: Record<string, number>;
  /** Ekranda görülen borç: bu arada değiştiyse sunucu kapatmaz, yeni bakiyeyi söyler. */
  expectedBalance?: number;
  /** KDV'li tahsilat oranı (yüzde): bakiyeden KDV hariç kısım düşer. */
  vatRate?: number;
  method?: PaymentMethod;
  paymentDate?: string;
  receivedById?: string;
  bankAccountId?: string;
  cardBusinessName?: string;
  note?: string;
}

/**
 * #5 Borcu kapat: tahsil edilen tutar (varsa) GERÇEK bir ödeme olarak (ödeme
 * geçmişinde görünür), kalan fark İNDİRİM olarak tek işlemde işlenir; borç
 * sıfırlanır. paidAmount=0 ise hiç para almadan kapatma (tamamı indirim).
 */
export async function settleCustomerDebt(
  id: string,
  input: SettleDebtInput,
): Promise<Customer> {
  const { data } = await api.post<Customer>(`/customers/${id}/settle`, input);
  return data;
}

export interface CreatePaymentInput {
  amount: number;
  method: PaymentMethod;
  receivedById?: string; // nakit
  bankAccountId?: string; // havale
  referenceNo?: string;
}

/** Tahsilat al; kalan borç anında döner. */
export async function createPayment(
  customerId: string,
  input: CreatePaymentInput,
): Promise<{ currentBalance: number }> {
  const { data } = await api.post<{ currentBalance: number }>(
    `/customers/${customerId}/payments`,
    input,
  );
  return data;
}

// ── Müşteri grupları ve sadakat ──
export const SEGMENT_LABELS: Record<CustomerSegment, string> = {
  retail: 'Perakende',
  wholesale: 'Toptan',
  dealer: 'Bayi',
  corporate: 'Kurumsal',
};

export interface LoyaltyTier {
  name: string;
  minTurnover: number;
  discountPercent: number;
}

export interface PricingProfile {
  segment: CustomerSegment | null;
  segmentLabel: string | null;
  listPercent: number;
  listSource: 'custom' | 'segment' | null;
  turnover12m: number;
  tier: LoyaltyTier | null;
  nextTier: (LoyaltyTier & { remaining: number }) | null;
  totalPercent: number;
}

/** Müşterinin grup liste indirimi + sadakat kademesi. */
export async function fetchPricingProfile(id: string): Promise<PricingProfile> {
  const { data } = await api.get<PricingProfile>(`/customers/${id}/pricing-profile`);
  return data;
}
