import { api } from './client';

/** Limit anahtarları (backend common/licensing/limits.ts). null = sınırsız. */
export type LimitKey = 'branches' | 'employees' | 'devices';
export type LimitValues = Record<LimitKey, number | null>;

export const LIMIT_LABELS: Record<LimitKey, string> = {
  branches: 'Şube',
  employees: 'Çalışan',
  devices: 'Cihaz',
};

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
