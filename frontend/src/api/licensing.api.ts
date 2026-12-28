import { api } from './client';

/** Limit anahtarları (backend common/licensing/limits.ts). null = sınırsız. */
export type LimitKey = 'branches' | 'employees' | 'devices' | 'stockItems' | 'pendingQuotes' | 'customers' | 'showcaseFeatured' | 'notificationsPerDay' | 'priceStrategies';
export type LimitValues = Record<LimitKey, number | null>;

export const LIMIT_KEYS: LimitKey[] = ['branches', 'employees', 'devices', 'stockItems', 'pendingQuotes', 'customers', 'showcaseFeatured', 'notificationsPerDay', 'priceStrategies'];

export const LIMIT_LABELS: Record<LimitKey, string> = {
  branches: 'Şube',
  employees: 'Çalışan',
  devices: 'Cihaz',
  stockItems: 'Stok',
  pendingQuotes: 'Bekleyen teklif',
  customers: 'Cari',
  showcaseFeatured: 'Vitrin öne çıkarma',
  notificationsPerDay: 'Günlük bildirim',
  priceStrategies: 'Fiyat stratejisi',
};

/** Dolunca yalnız yeni ekleme engellenen kullanım limitleri (backend common/licensing/limits.ts USAGE_KINDS). */
export type UsageKind = 'stock' | 'quote' | 'customer';
export const USAGE_KIND_KEY: Record<UsageKind, 'stockItems' | 'pendingQuotes' | 'customers'> = {
  stock: 'stockItems',
  quote: 'pendingQuotes',
  customer: 'customers',
};
export const USAGE_LIMIT_CODES = ['STOCK_LIMIT', 'QUOTE_LIMIT', 'CUSTOMER_LIMIT'] as const;

export interface UsageSummary {
  limit: number | null;
  used: number;
  remaining: number | null;
}
export type UsageOverview = Record<'stockItems' | 'pendingQuotes' | 'customers', UsageSummary>;

export interface LimitSummary {
  limits: LimitValues;
  usage: Record<LimitKey, number>;
  remaining: Record<LimitKey, number | null>;
  /** Kullanımı limitin üstünde kalan alanlar (yükseltme öncesinden kalan fazlalık). */
  over: LimitKey[];
}

export interface AccountLimits extends LimitSummary {
  rootId: string;
  rootName: string;
  isBranch: boolean;
  plan: { key: string; name: string | null; priceText: string | null };
  holder: { userId: string; fullName: string } | null;
}

export interface BusinessLimitRow extends LimitSummary {
  shopId: string;
  name: string;
  plan: string;
  planName: string | null;
  /** İşletmeye özel (paketi ezen) değerler. */
  override: Partial<LimitValues>;
}

export interface SessionView {
  id: string;
  userId: string;
  fullName: string;
  deviceLabel: string;
  ip: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  current: boolean;
}

export interface PlanView {
  id: string;
  key: string;
  name: string;
  description: string | null;
  limits: LimitValues;
  features: Record<string, boolean>;
  durationDays: number | null;
  priceText: string | null;
  isActive: boolean;
  sortOrder: number;
  shopCount: number;
}

export interface PlanInput {
  key?: string;
  name?: string;
  description?: string | null;
  maxBranches?: number | null;
  maxEmployees?: number | null;
  maxDevices?: number | null;
  maxStockItems?: number | null;
  maxPendingQuotes?: number | null;
  maxCustomers?: number | null;
  maxShowcaseFeatured?: number | null;
  maxPriceStrategies?: number | null;
  features?: Record<string, boolean>;
  durationDays?: number | null;
  priceText?: string | null;
  isActive?: boolean;
  sortOrder?: number;
}

export interface LicenseStatus {
  mode: 'unlicensed' | 'licensed' | 'expired' | 'restricted';
  required: boolean;
  source: 'settings' | 'env' | null;
  valid: boolean;
  error: string | null;
  licensee: string | null;
  licenseId: string | null;
  maxBusinesses: number | null;
  expiresAt: string | null;
  issuedAt: string | null;
  features: string[] | null;
  daysLeft: number | null;
  readOnly: boolean;
  publicKeyConfigured: boolean;
  businessCount: number;
  replica: boolean;
}

export interface Branding {
  productName: string;
  logoUrl: string;
  supportEmail: string;
  supportPhone: string;
  supportUrl: string;
}

/** Ekleme ekranındaki bildirim durumu: sınırsız/bol → gizli, az kaldı (≤3) → uyarı, dolu → engel açıklaması; muaf (sistem sahibi) → gizli. */
export function usageNoticeState(u: UsageSummary | undefined, exempt = false): 'hidden' | 'low' | 'full' {
  if (exempt || !u || u.limit === null || u.remaining === null) return 'hidden';
  if (u.remaining === 0) return 'full';
  return u.remaining <= 3 ? 'low' : 'hidden';
}

/** Limit kullanımı metni: "1/2" ya da sınırsızsa "1/∞". */
export function usageText(used: number, limit: number | null): string {
  return `${used}/${limit === null ? '∞' : limit}`;
}

// ── Oturumsuz ──
export async function fetchBranding(): Promise<Branding> {
  const { data } = await api.get<Branding>('/branding');
  return data;
}

// ── İşletme tarafı ──
export async function fetchAccount(shopId: string): Promise<AccountLimits> {
  const { data } = await api.get<AccountLimits>(`/shops/${shopId}/account`);
  return data;
}

/** Ekleme ekranları için kalan stok/teklif/cari hakkı (işletmenin her üyesi). */
export async function fetchUsage(shopId: string): Promise<UsageOverview> {
  const { data } = await api.get<UsageOverview>(`/shops/${shopId}/usage`);
  return data;
}

export async function createBranch(shopId: string, input: { name: string; copyCatalog?: boolean; copySettings?: boolean }) {
  const { data } = await api.post(`/shops/${shopId}/branches`, input);
  return data;
}

export async function fetchShopSessions(shopId: string): Promise<SessionView[]> {
  const { data } = await api.get<SessionView[]>(`/shops/${shopId}/sessions`);
  return data;
}

export async function revokeShopSession(shopId: string, sessionId: string): Promise<void> {
  await api.delete(`/shops/${shopId}/sessions/${sessionId}`);
}

export async function fetchMySessions(): Promise<SessionView[]> {
  const { data } = await api.get<SessionView[]>('/auth/sessions');
  return data;
}

export async function revokeMySession(sessionId: string): Promise<void> {
  await api.delete(`/auth/sessions/${sessionId}`);
}

export async function revokeMyOtherSessions(): Promise<number> {
  const { data } = await api.delete<{ revoked: number }>('/auth/sessions');
  return data.revoked;
}

// ── Platform (sistem sahibi) ──
export async function fetchPlans(): Promise<PlanView[]> {
  const { data } = await api.get<PlanView[]>('/platform/plans');
  return data;
}
export async function createPlan(input: PlanInput): Promise<PlanView> {
  const { data } = await api.post<PlanView>('/platform/plans', input);
  return data;
}
export async function updatePlan(id: string, input: PlanInput): Promise<PlanView> {
  const { data } = await api.patch<PlanView>(`/platform/plans/${id}`, input);
  return data;
}
export async function deletePlan(id: string): Promise<void> {
  await api.delete(`/platform/plans/${id}`);
}

export async function fetchLicense(): Promise<LicenseStatus> {
  const { data } = await api.get<LicenseStatus>('/platform/license');
  return data;
}
export async function saveLicense(key: string): Promise<LicenseStatus> {
  const { data } = await api.put<LicenseStatus>('/platform/license', { key });
  return data;
}
export async function fetchBrandingAdmin(): Promise<Branding> {
  const { data } = await api.get<Branding>('/platform/branding');
  return data;
}
export async function saveBranding(patch: Partial<Branding>): Promise<Branding> {
  const { data } = await api.patch<Branding>('/platform/branding', patch);
  return data;
}

export async function fetchLimitsOverview(): Promise<BusinessLimitRow[]> {
  const { data } = await api.get<BusinessLimitRow[]>('/platform/limits');
  return data;
}
export async function setBusinessLimits(
  id: string,
  limits: Partial<Record<LimitKey, number | null | 'plan'>>,
): Promise<BusinessLimitRow> {
  const { data } = await api.patch<BusinessLimitRow>(`/platform/businesses/${id}/limits`, { limits });
  return data;
}
export async function fetchBusinessSessions(id: string): Promise<SessionView[]> {
  const { data } = await api.get<SessionView[]>(`/platform/businesses/${id}/sessions`);
  return data;
}
export async function revokeBusinessSession(id: string, sessionId: string): Promise<void> {
  await api.delete(`/platform/businesses/${id}/sessions/${sessionId}`);
}
export async function revokeAllBusinessSessions(id: string): Promise<number> {
  const { data } = await api.delete<{ revoked: number }>(`/platform/businesses/${id}/sessions`);
  return data.revoked;
}

// ── Panelden lisans yönetimi (sistem sahibi; Platform › Lisans) ──
export type IssuedLicenseStatus = 'active' | 'superseded' | 'revoked';

export interface IssuedLicense {
  id: string;
  kind: 'business' | 'installation';
  licenseCode: string;
  version: number;
  previousId: string | null;
  status: IssuedLicenseStatus;
  shopId: string | null;
  shopName: string | null;
  licensee: string;
  planKey: string | null;
  limits: Record<string, number | null> | null;
  features: string[] | null;
  maxBusinesses: number | null;
  expiresAt: string | null;
  daysLeft: number | null;
  expired: boolean;
  note: string | null;
  issuedByName: string | null;
  issuedAt: string;
  revokedAt: string | null;
  revokeReason: string | null;
  /** İmzalı anahtar yalnız ayrıntıda gelir. */
  key?: string;
}

export interface SignerStatus {
  configured: boolean;
  reason: string | null;
  publicKeyPem: string | null;
  trustedByServer: boolean;
}

export interface ExpiringBusiness {
  shopId: string;
  name: string;
  plan: string;
  subscriptionUntil: string;
  daysLeft: number;
  limits: LimitValues;
  usage: Record<LimitKey, number>;
  over: LimitKey[];
  license: { id: string; licenseCode: string; version: number; expiresAt: string | null } | null;
}

export interface IssuedLicenseFilter {
  shopId?: string;
  status?: IssuedLicenseStatus | 'all';
  kind?: 'business' | 'installation';
  expiringInDays?: number;
  expired?: boolean;
  q?: string;
}

export interface LicenseCreateInput {
  shopId: string;
  expiresAt: string;
  planKey?: string;
  limits?: Partial<Record<LimitKey, number | null>>;
  features?: Record<string, boolean>;
  note?: string;
}

export interface LicenseReviseInput {
  expiresAt?: string;
  extendDays?: number;
  planKey?: string;
  limits?: Partial<Record<LimitKey, number | null>>;
  features?: Record<string, boolean>;
  note?: string | null;
}

export async function fetchSigner(): Promise<SignerStatus> {
  const { data } = await api.get<SignerStatus>('/platform/licenses/signer');
  return data;
}
export async function fetchIssuedLicenses(f: IssuedLicenseFilter = {}): Promise<IssuedLicense[]> {
  const params: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== '') params[k] = v as string | number | boolean;
  const { data } = await api.get<IssuedLicense[]>('/platform/licenses', { params });
  return data;
}
export async function fetchExpiringBusinesses(days: number): Promise<ExpiringBusiness[]> {
  const { data } = await api.get<ExpiringBusiness[]>('/platform/licenses/expiring', { params: { days } });
  return data;
}
export async function fetchIssuedLicense(id: string): Promise<{ license: IssuedLicense; history: IssuedLicense[] }> {
  const { data } = await api.get<{ license: IssuedLicense; history: IssuedLicense[] }>(`/platform/licenses/${id}`);
  return data;
}
export async function createIssuedLicense(input: LicenseCreateInput): Promise<IssuedLicense> {
  const { data } = await api.post<IssuedLicense>('/platform/licenses', input);
  return data;
}
export async function reviseIssuedLicense(id: string, input: LicenseReviseInput): Promise<IssuedLicense> {
  const { data } = await api.patch<IssuedLicense>(`/platform/licenses/${id}`, input);
  return data;
}
export async function revokeIssuedLicense(id: string, input: { reason?: string; resetLimits?: boolean } = {}) {
  const { data } = await api.post<{ license: IssuedLicense; appliedKeyCleared: boolean; limitsReset: boolean }>(
    `/platform/licenses/${id}/revoke`,
    input,
  );
  return data;
}
export async function createInstallationLicense(input: {
  licensee: string;
  maxBusinesses: number | null;
  expiresAt: string | null;
  features: string[] | null;
  apply?: boolean;
  note?: string;
}) {
  const { data } = await api.post<{ license: IssuedLicense; trustedByServer: boolean; applied: boolean }>(
    '/platform/licenses/installation',
    input,
  );
  return data;
}
