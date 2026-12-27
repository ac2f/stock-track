import type { ShowcaseSummary } from '../lib/showcaseNotice';
import { api } from './client';
import type { Paginated } from '../types';

/** İşletme tarafı: müşteri hesaplarından ve vitrinden gelen talepler, hesap bağlama. */

export interface IncomingRequest {
  id: string;
  title: string;
  description: string;
  status: 'new' | 'seen' | 'converting' | 'quoted' | 'declined' | 'cancelled';
  /** Teklife çevrilebilir ya da reddedilebilir (açılan teklifi silinen talep de). */
  canAnswer: boolean;
  /** Müşteri hesabından mı, üye olmadan vitrinden mi geldi. */
  source: 'account' | 'showcase';
  pick: { typeId: string; typeName: string; measureLabel: string | null; measure: number | null; quantity: number; unit: string; estimate: number | null; currency: string | null } | null;
  createdAt: string;
  quantity: number;
  widthMm: number | null;
  heightMm: number | null;
  materialPreference: string | null;
  declineReason: string | null;
  contact: { name: string; companyName: string | null; phone: string; email: string | null; province: string | null; district: string | null };
  billing: { taxId: string | null; taxOffice: string | null } | null;
  attachmentCount: number;
  customerId: string | null;
  quote: { id: string; quoteNo: string; status: string; total: number; currency: string } | null;
  attachments?: { id: string; fileName: string; mimeType: string; size: number }[];
  matches?: { id: string; name: string; companyName: string | null }[];
}

export interface AccountLink {
  id: string;
  status: 'requested' | 'active' | 'invited';
  note: string | null;
  inviteExpiresAt: string | null;
  /** Müşteri kendi panelinde malzemesini görüyor mu? */
  showMaterials: boolean;
  customer: { id: string; name: string; phone: string | null } | null;
  account: { fullName: string; companyName: string | null; phone: string | null; phoneVerified: boolean; province: string | null; district: string | null } | null;
  suggestions: { id: string; name: string; companyName: string | null }[];
}

export interface QuoteActivity {
  id: string;
  action: 'accepted' | 'rejected' | 'revision';
  note: string | null;
  at: string;
  quote: { id: string; quoteNo: string; status: string };
  customerName: string | null;
}

const P = '/customer-requests';

export const customerRequests = {
  list: async (status: string, page = 1) => (await api.get<Paginated<IncomingRequest>>(P, { params: { status, page, limit: 20 } })).data,
  summary: async () => (await api.get<{ newRequests: number; linkRequests: number; total: number; showcase?: ShowcaseSummary }>(`${P}/summary`)).data,
  activity: async () => (await api.get<QuoteActivity[]>(`${P}/activity`)).data,
  get: async (id: string) => (await api.get<IncomingRequest>(`${P}/${id}`)).data,
  decline: async (id: string, reason?: string) => (await api.post(`${P}/${id}/decline`, { reason: reason || undefined })).data,
  convert: async (id: string, customerId?: string) =>
    (await api.post<{ quoteId: string; quoteNo: string; customerId: string; customerCreated: boolean }>(`${P}/${id}/convert`, { customerId }, { silent: true })).data,
  links: async () => (await api.get<AccountLink[]>(`${P}/links`)).data,
  invite: async (customerId: string) =>
    (await api.post<{ code: string; expiresAt: string; customer: { name: string } }>(`${P}/links/invite`, { customerId })).data,
  approve: async (linkId: string, customerId: string) => (await api.post(`${P}/links/${linkId}/approve`, { customerId })).data,
  declineLink: async (linkId: string) => (await api.post(`${P}/links/${linkId}/decline`)).data,
  showMaterials: async (linkId: string, show: boolean) => (await api.post(`${P}/links/${linkId}/materials`, { show }, { silent: true })).data,
  revoke: async (linkId: string) => (await api.post(`${P}/links/${linkId}/revoke`)).data,
};
