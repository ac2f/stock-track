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
