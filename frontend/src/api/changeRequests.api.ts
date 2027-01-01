import { api } from './client';
import type { Paginated } from '../types';

export type ChangeRequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

/** Fark görünümünde bir satır. */
export interface ChangeRow {
  key: string;
  label: string;
  before: unknown;
  after: unknown;
}

/** Sistem sahibi onayına giden değişiklik talebi (backend ChangeRequestView). */
export interface ChangeRequest {
  id: string;
  shopId: string;
  shopName: string | null;
  type: string;
  typeLabel: string;
  status: ChangeRequestStatus;
  title: string;
  rows: ChangeRow[];
  reason: string | null;
  hasAttachment: boolean;
  requestedBy: { id: string | null; name: string };
  decidedBy: { id: string | null; name: string | null } | null;
  decisionNote: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Yalnız sistem sahibinin ayrıntı görünümünde: talepten sonra değişen mevcut veri. */
  conflicts?: string[];
}

export interface ChangeRequestQuery {
  status?: ChangeRequestStatus;
  type?: string;
  shopId?: string;
  page?: number;
  limit?: number;
}

export const STATUS_LABELS: Record<ChangeRequestStatus, string> = {
  pending: 'Bekliyor',
  approved: 'Onaylandı',
  rejected: 'Reddedildi',
  cancelled: 'Geri çekildi',
};

/** Talep türleri (süzgeç listesi); backend change-request.types.ts ile aynı. */
export const REQUEST_TYPES: { id: string; label: string }[] = [
  { id: 'catalog_category_create', label: 'Yeni malzeme türü' },
  { id: 'catalog_category_rename', label: 'Malzeme türü adı değişikliği' },
  { id: 'catalog_category_delete', label: 'Malzeme türü silme' },
  { id: 'catalog_template_create', label: 'Yeni ürün türü' },
  { id: 'catalog_template_update', label: 'Ürün türü düzenleme' },
  { id: 'catalog_template_delete', label: 'Ürün türü silme' },
  { id: 'catalog_template_merge', label: 'Ürün türü birleştirme' },
  { id: 'catalog_dedupe', label: 'Katalog kopya temizliği' },
  { id: 'catalog_template_review', label: 'Otomatik açılan ürün türü' },
  { id: 'business_info', label: 'İşletme bilgileri' },
  { id: 'business_logo', label: 'İşletme logosu' },
];

// ── İşletme tarafı ───────────────────────────────────────────────────

export async function fetchMyRequests(q: ChangeRequestQuery = {}): Promise<Paginated<ChangeRequest>> {
  return (await api.get<Paginated<ChangeRequest>>('/change-requests', { params: q })).data;
}

export async function fetchMyPending(): Promise<ChangeRequest[]> {
  return (await api.get<ChangeRequest[]>('/change-requests/pending')).data;
}

export async function cancelRequest(id: string): Promise<ChangeRequest> {
  return (await api.post<ChangeRequest>(`/change-requests/${id}/cancel`)).data;
}

/** Bekleyen logonun önizlemesi (data: URL). */
export async function fetchRequestAttachment(id: string, admin = false): Promise<string | null> {
  const path = admin ? `/platform/change-requests/${id}/attachment` : `/change-requests/${id}/attachment`;
  return (await api.get<{ dataUrl: string | null }>(path)).data.dataUrl;
}

// ── Sistem sahibi (Platform › Onay bekleyenler) ─────────────────────

export async function fetchAllRequests(q: ChangeRequestQuery = {}): Promise<Paginated<ChangeRequest>> {
  return (await api.get<Paginated<ChangeRequest>>('/platform/change-requests', { params: q })).data;
}

export async function fetchRequestSummary(): Promise<{ total: number; byType: Record<string, number> }> {
  return (await api.get<{ total: number; byType: Record<string, number> }>('/platform/change-requests/summary')).data;
}

export async function fetchRequestDetail(id: string): Promise<ChangeRequest> {
  return (await api.get<ChangeRequest>(`/platform/change-requests/${id}`)).data;
}

export async function approveRequest(id: string, input: { note?: string; force?: boolean; seenUpdatedAt?: string } = {}): Promise<ChangeRequest> {
  return (await api.post<ChangeRequest>(`/platform/change-requests/${id}/approve`, input)).data;
}

export async function rejectRequest(id: string, note: string): Promise<ChangeRequest> {
  return (await api.post<ChangeRequest>(`/platform/change-requests/${id}/reject`, { note })).data;
}

// ── Logo ─────────────────────────────────────────────────────────────

export async function fetchLogo(): Promise<string | null> {
  return (await api.get<{ dataUrl: string | null }>('/settings/logo')).data.dataUrl;
}

export interface LogoResult {
  /** true: sistem sahibi, hemen uygulandı; false: onaya gitti. */
  applied: boolean;
  request: ChangeRequest | null;
}

/** Standartlaştırılmış 512×512 PNG'yi gönderir (sunucu yine katı doğrular). */
export async function uploadLogo(png: Blob): Promise<LogoResult> {
  const fd = new FormData();
  fd.append('file', png, 'logo.png');
  return (await api.post<LogoResult>('/settings/logo', fd, { silent: true })).data;
}

export async function removeLogo(): Promise<LogoResult> {
  return (await api.delete<LogoResult>('/settings/logo', { silent: true })).data;
}

export interface PendingBusinessChanges {
  info: ChangeRequest | null;
  logo: ChangeRequest | null;
}

export async function fetchPendingBusiness(): Promise<PendingBusinessChanges> {
  return (await api.get<PendingBusinessChanges>('/settings/business/pending')).data;
}
