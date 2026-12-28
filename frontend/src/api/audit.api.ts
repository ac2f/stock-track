import { api } from './client';

export interface AuditEntry {
  id: string;
  createdAt: string;
  shopId: string | null;
  userId: string | null;
  userName: string | null;
  actorRole: string;
  action: string;
  entity: string;
  entityId: string | null;
  summary: string | null;
  changes: Record<string, unknown> | null;
  method: string | null;
  path: string | null;
  ip: string | null;
}

export interface AuditQuery {
  entity?: string;
  entityId?: string;
  action?: string;
  userId?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export interface AuditPage {
  items: AuditEntry[];
  meta: { total: number; page: number; limit: number; pageCount: number };
}

export async function fetchAuditLogs(q: AuditQuery): Promise<AuditPage> {
  const params = Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== ''));
  const { data } = await api.get<AuditPage>('/audit-logs', { params });
  return data;
}

/** Bir yıldan eski kayıtlar sıkıştırılmış arşivdedir; ekranda aranmaz, ay ay indirilir. */
export interface ArchiveMonth {
  month: string; // YYYY-MM
  rows: number;
}

export type ArchiveRow = Pick<AuditEntry, 'createdAt' | 'userName' | 'actorRole' | 'action' | 'entity' | 'entityId' | 'summary' | 'changes' | 'ip'>;

export async function fetchArchiveMonths(): Promise<ArchiveMonth[]> {
  const { data } = await api.get<ArchiveMonth[]>('/audit-logs/archives');
  return data;
}

/** Bir ayın arşivlenmiş kayıtları (sunucu satır başına bir JSON yollar). */
export async function fetchArchiveRows(month: string): Promise<ArchiveRow[]> {
  const { data } = await api.get<string>(`/audit-logs/archives/${month}`, { responseType: 'text', transformResponse: (d: string) => d });
  return data.split('\n').filter(Boolean).map((l) => JSON.parse(l) as ArchiveRow);
}
