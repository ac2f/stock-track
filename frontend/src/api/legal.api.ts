import { api } from './client';

export type LegalKind = 'privacy' | 'terms' | 'consent' | 'cookie' | 'marketing';

export interface LegalDoc {
  id: string;
  kind: LegalKind;
  kindLabel: string;
  version: number;
  title: string;
  body: string;
  required: boolean;
  publishedAt: string | null;
}

export interface LegalStatus {
  pending: LegalDoc[];
  optional: (LegalDoc & { granted: boolean })[];
}

export interface LegalAdminDoc extends LegalDoc {
  status: 'draft' | 'published' | 'retired';
  acceptances: number;
  revoked: number;
}

/** Herkese açık: yayımlanmış güncel metinler (kayıt formu). */
export async function fetchLegalCurrent(): Promise<LegalDoc[]> {
  const { data } = await api.get<LegalDoc[]>('/legal/current');
  return data;
}

export async function fetchLegalStatus(): Promise<LegalStatus> {
  const { data } = await api.get<LegalStatus>('/legal/me/status');
  return data;
}

export async function acceptLegal(documentIds: string[]): Promise<void> {
  await api.post('/legal/me/accept', { documentIds });
}

export async function setConsent(kind: LegalKind, granted: boolean): Promise<LegalStatus> {
  const { data } = await api.put<LegalStatus>(`/legal/me/consents/${kind}`, { granted });
  return data;
}

// ── Sistem sahibi ──
export async function fetchLegalAdmin(): Promise<LegalAdminDoc[]> {
  const { data } = await api.get<LegalAdminDoc[]>('/legal/admin/documents');
  return data;
}

export async function createLegalDraft(input: { kind: LegalKind; title: string; body: string; required?: boolean }) {
  const { data } = await api.post('/legal/admin/documents', input);
  return data;
}

export async function updateLegalDraft(id: string, input: { title?: string; body?: string; required?: boolean }) {
  const { data } = await api.patch(`/legal/admin/documents/${id}`, input);
  return data;
}

export async function publishLegal(id: string) {
  const { data } = await api.post(`/legal/admin/documents/${id}/publish`);
  return data;
}

export async function deleteLegalDraft(id: string): Promise<void> {
  await api.delete(`/legal/admin/documents/${id}`);
}
