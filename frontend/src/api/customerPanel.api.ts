import type { BalanceTotal } from '../lib/money';
import type { QuoteReply } from '../lib/quoteReply';
import type { OwnerMaterials } from './stock.api';
import type { QuoteLineMeasure } from '../lib/quoteLineMeasure';
import type { PendingJobs, StatementDay, StatementEntryDetail } from './customers.api';
import { api } from './client';
import type { Paginated } from '../types';
import type { CustomerJobFile, CustomerProof } from './field.api';

/** Müşteri paneli (yalnız müşteri hesabı): işletmeye ait yalnız müşteriye açık alanlar gelir. */

export interface PanelShop {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  province: string | null;
  district: string | null;
}

export interface CustomerProfile {
  id: string;
  email: string;
  accountType: 'individual' | 'corporate';
  fullName: string;
  companyName: string | null;
  taxId: string | null;
  taxOffice: string | null;
  phone: string;
  province: string;
  district: string;
  addressLine: string | null;
  status: 'active' | 'pending' | 'suspended';
  notifyEmail: boolean;
  notifyWhatsapp: boolean;
}

export type RequestStatus = 'new' | 'seen' | 'quoted' | 'declined' | 'cancelled';

export interface RequestAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
}

export interface PanelRequest {
  id: string;
  title: string;
  description: string;
  status: RequestStatus;
  createdAt: string;
  declineReason: string | null;
  quantity: number;
  widthMm: number | null;
  heightMm: number | null;
  materialPreference: string | null;
  attachmentCount: number;
  shop: PanelShop;
  /** Gönderilmemiş teklifte durum 'preparing', öteki alanlar boş. */
  quote: { id: string | null; quoteNo: string | null; status: string; total: number | null; currency: string | null } | null;
  attachments?: RequestAttachment[];
}

export interface PanelQuoteSummary {
  id: string;
  quoteNo: string;
  status: string;
  total: number;
  currency: string;
  validUntil: string | null;
  date: string;
  revisionPending: boolean;
  /** Yerine yeni teklif verildi. */
  replaced?: boolean;
  shop: PanelShop;
}

export interface PanelQuote extends PanelQuoteSummary {
  subtotal: number;
  discountAmount: number;
  discountLabel: string | null;
  note: string | null;
  items: { strategyCode?: string | null; name: string; description: string | null; quantity: number; unit: string | null; measure?: QuoteLineMeasure | null; widthMm?: number | null; heightMm?: number | null; unitPrice: number | null; lineTotal: number | null }[];
  reply?: QuoteReply | null;
  replacesNo?: string | null;
  /** Görülen hâlin izi; yanıtla geri gönderilir (eski sunucuda yok). */
  revision?: string;
  history: { action: 'accepted' | 'rejected' | 'revision'; note: string | null; at: string }[];
}

export interface PanelLink {
  id: string;
  status: 'active' | 'requested' | 'declined';
  shop: PanelShop;
  /** İşletme malzemenizi burada göstermeyi açtı mı? */
  showMaterials?: boolean;
  balance: number | null;
  balances?: Record<string, number> | null;
}

export interface PanelStatement {
  shop: PanelShop;
  balance: number;
  balances?: Record<string, number>;
  total?: BalanceTotal | null;
  entries: {
    id?: string;
    date: string;
    type: string;
    sourceType?: string;
    amount: number;
    balanceAfter: number;
    currency?: string;
    description: string | null;
  }[];
  /** Gün → teklif → malzeme türü görünümü (eski sürüm arka uçta yok). */
  details?: Record<string, StatementEntryDetail>;
  days?: StatementDay[];
  pending?: PendingJobs;
}

export interface PanelOrders {
  jobs: { id: string; name: string; status: string; stage: string | null; quantity: number; quantityUnit?: string; date: string; completedAt: string | null; total: number | null; currency: string; quoteNo: string | null; shop: PanelShop }[];
  sales: { id: string; date: string; total: number | null; currency: string; items: string; shop: PanelShop }[];
}

export interface DirectoryShop extends PanelShop {
  description: string | null;
  website: string | null;
  labels: string[];
}

export interface NewRequestInput {
  shopId: string;
  title: string;
  description: string;
  widthMm?: number;
  heightMm?: number;
  quantity?: number;
  materialPreference?: string;
  shareBilling?: boolean;
}

const P = '/customer-panel';

export const customerPanel = {
  summary: async () => (await api.get<{ quotesAwaiting: number; openRequests: number; proofsAwaiting: number }>(`${P}/summary`)).data,
  profile: async () => (await api.get<CustomerProfile>(`${P}/profile`)).data,
  updateProfile: async (patch: Partial<CustomerProfile>) => (await api.patch<CustomerProfile>(`${P}/profile`, patch)).data,
  changePassword: async (currentPassword: string, newPassword: string) =>
    (await api.post(`${P}/change-password`, { currentPassword, newPassword })).data,
  directory: async (params: { search?: string; province?: string; district?: string; page?: number }) =>
    (await api.get<Paginated<DirectoryShop>>(`${P}/directory`, { params })).data,
  requests: async () => (await api.get<PanelRequest[]>(`${P}/requests`)).data,
  request: async (id: string) => (await api.get<PanelRequest>(`${P}/requests/${id}`)).data,
  createRequest: async (input: NewRequestInput) => (await api.post<PanelRequest>(`${P}/requests`, input)).data,
  cancelRequest: async (id: string) => (await api.post(`${P}/requests/${id}/cancel`)).data,
  uploadAttachment: async (id: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return (await api.post(`${P}/requests/${id}/attachments`, form)).data;
  },
  quotes: async () => (await api.get<PanelQuoteSummary[]>(`${P}/quotes`)).data,
  quote: async (id: string) => (await api.get<PanelQuote>(`${P}/quotes/${id}`)).data,
  decide: async (id: string, action: 'accept' | 'reject' | 'revision', note?: string, seen?: string) =>
    (await api.post(`${P}/quotes/${id}/${action}`, { note: note || undefined, ...(action !== 'revision' && { seen }) })).data,
  links: async () => (await api.get<PanelLink[]>(`${P}/links`)).data,
  redeem: async (code: string) => (await api.post(`${P}/links/redeem`, { code })).data,
  requestLink: async (shopId: string, note?: string) => (await api.post(`${P}/links`, { shopId, note: note || undefined })).data,
  removeLink: async (id: string) => (await api.delete(`${P}/links/${id}`)).data,
  statement: async (linkId: string) => (await api.get<PanelStatement>(`${P}/links/${linkId}/statement`)).data,
  materials: async (linkId: string) => (await api.get<OwnerMaterials & { shop: PanelShop }>(`${P}/links/${linkId}/materials`)).data,
  orders: async () => (await api.get<PanelOrders>(`${P}/orders`)).data,
  proofs: async () => (await api.get<CustomerProof[]>(`${P}/proofs`)).data,
  respondProof: async (id: string, decision: 'approve' | 'revision', note?: string) =>
    (await api.post<CustomerProof>(`${P}/proofs/${id}/${decision}`, { note: note || undefined })).data,
  jobFiles: async () => (await api.get<CustomerJobFile[]>(`${P}/job-files`)).data,
};

/** Prova ya da müşteriye açık iş dosyasını oturum anahtarıyla indirip yeni sekmede açar. */
export async function openPanelFile(kind: 'proof' | 'job', id: string): Promise<void> {
  const res = await api.get<Blob>(kind === 'proof' ? `${P}/proofs/${id}/file` : `${P}/job-files/${id}`, { responseType: 'blob' });
  const href = URL.createObjectURL(res.data);
  window.open(href, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}

/** Ek dosyayı oturum anahtarıyla indirip yeni sekmede açar (adres çubuğunda anahtar taşınmaz). */
export async function openRequestAttachment(requestId: string, attachmentId: string, shopSide = false): Promise<void> {
  const url = shopSide ? `/customer-requests/${requestId}/attachments/${attachmentId}` : `/customer-panel/requests/${requestId}/attachments/${attachmentId}`;
  const res = await api.get<Blob>(url, { responseType: 'blob' });
  const href = URL.createObjectURL(res.data);
  window.open(href, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}
