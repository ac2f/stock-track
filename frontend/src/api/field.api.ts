import { api } from './client';

/** Saha ve üretim: ek dosyalar, prova onayı, iş aşamaları/pano, keşif-montaj takvimi (docs/SAHA.md). */

export type ParentKind = 'quotes' | 'jobs';

export interface FieldAttachment {
  id: string;
  quoteId: string | null;
  jobId: string | null;
  fileName: string;
  mimeType: string;
  size: number;
  customerVisible: boolean;
  createdAt: string;
}

export type ProofStatus = 'pending' | 'approved' | 'revision' | 'withdrawn';

export interface FieldProof {
  id: string;
  version: number;
  label: string;
  title: string | null;
  note: string | null;
  status: ProofStatus;
  fileName: string;
  mimeType: string;
  size: number;
  createdAt: string;
  respondedAt: string | null;
  responseNote: string | null;
  respondedVia: 'panel' | 'portal' | null;
  respondedBy: string | null;
}

export interface JobStage {
  id: string;
  name: string;
  position: number;
}

export interface BoardCard {
  id: string;
  name: string;
  status: string;
  quantity: number;
  quantityUnit?: string;
  widthMm: number | null;
  heightMm: number | null;
  customerName: string | null;
  machineName: string | null;
  stageChangedAt: string | null;
  nextAppointment: string | null;
}

export interface Board {
  stages: JobStage[];
  columns: { stage: JobStage | null; jobs: BoardCard[] }[];
}

export interface StageHistoryEntry {
  id: string;
  from: string | null;
  to: string;
  by: string | null;
  note: string | null;
  at: string;
}

export type AppointmentKind = 'survey' | 'install' | 'delivery';
export type AppointmentStatus = 'planned' | 'done' | 'cancelled';

export interface Appointment {
  id: string;
  kind: AppointmentKind;
  title: string;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  address: string | null;
  assignees: { id: string; name: string }[];
  note: string | null;
  status: AppointmentStatus;
  jobId: string | null;
  quoteId: string | null;
  quoteNo: string | null;
  jobName: string | null;
  customerName: string | null;
  customerPhone: string | null;
}

export interface AppointmentConflict {
  id: string;
  title: string;
  startsAt: string;
  users: string[];
}

export interface AppointmentInput {
  jobId?: string | null;
  quoteId?: string | null;
  kind?: AppointmentKind;
  title?: string;
  startsAt?: string;
  durationMinutes?: number;
  address?: string;
  assigneeIds?: string[];
  note?: string;
  status?: AppointmentStatus;
}

/** Müşteri panelinde/portalda görünen prova (iç not yok). */
export interface CustomerProof {
  id: string;
  version: number;
  label: string;
  title: string | null;
  note: string | null;
  status: ProofStatus;
  fileName: string;
  mimeType: string;
  size: number;
  createdAt: string;
  respondedAt: string | null;
  responseNote: string | null;
  canRespond: boolean;
  subject: { kind: 'quote' | 'job'; quoteNo: string | null; jobName: string | null };
  shop: { id: string; name: string };
}

export interface CustomerJobFile {
  id: string;
  jobId: string;
  jobName: string;
  fileName: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

export const KIND_LABEL: Record<AppointmentKind, string> = { survey: 'Keşif', install: 'Montaj', delivery: 'Teslim' };
export const APPOINTMENT_STATUS_LABEL: Record<AppointmentStatus, string> = { planned: 'Planlı', done: 'Tamamlandı', cancelled: 'İptal' };
export const PROOF_STATUS_LABEL: Record<ProofStatus, string> = {
  pending: 'Onay bekliyor',
  approved: 'Onaylandı',
  revision: 'Düzeltme istendi',
  withdrawn: 'Geri çekildi',
};

const P = '/field';

function formOf(file: File, extra: Record<string, string | undefined>): FormData {
  const f = new FormData();
  f.append('file', file);
  for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== '') f.append(k, v);
  return f;
}

/** Dosyayı oturum anahtarıyla indirip yeni sekmede açar (adres çubuğunda anahtar taşınmaz). */
export async function openFieldFile(kind: 'attachments' | 'proofs', id: string): Promise<void> {
  const res = await api.get<Blob>(`${P}/${kind}/${id}/file`, { responseType: 'blob' });
  const href = URL.createObjectURL(res.data);
  window.open(href, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}

export const field = {
  // ek dosyalar
  attachments: async (kind: ParentKind, id: string) => (await api.get<FieldAttachment[]>(`${P}/${kind}/${id}/attachments`)).data,
  addAttachment: async (kind: ParentKind, id: string, file: File, customerVisible = false) =>
    (await api.post<FieldAttachment>(`${P}/${kind}/${id}/attachments`, formOf(file, { customerVisible: customerVisible ? 'true' : undefined }))).data,
  setVisible: async (id: string, customerVisible: boolean) => (await api.patch<FieldAttachment>(`${P}/attachments/${id}`, { customerVisible })).data,
  removeAttachment: async (id: string) => void (await api.delete(`${P}/attachments/${id}`)),
  // prova
  proofs: async (kind: ParentKind, id: string) => (await api.get<FieldProof[]>(`${P}/${kind}/${id}/proofs`)).data,
  addProof: async (kind: ParentKind, id: string, file: File, meta: { title?: string; note?: string }) =>
    (await api.post<FieldProof>(`${P}/${kind}/${id}/proofs`, formOf(file, meta))).data,
  withdrawProof: async (id: string) => (await api.post<FieldProof>(`${P}/proofs/${id}/withdraw`)).data,
  // aşamalar
  stages: async () => (await api.get<JobStage[]>(`${P}/stages`)).data,
  saveStages: async (stages: { id?: string; name: string }[]) => (await api.put<JobStage[]>(`${P}/stages`, { stages })).data,
  board: async () => (await api.get<Board>(`${P}/board`)).data,
  stageHistory: async (jobId: string) => (await api.get<StageHistoryEntry[]>(`${P}/jobs/${jobId}/stage-history`)).data,
  advance: async (jobId: string, note?: string) => (await api.post(`${P}/jobs/${jobId}/advance`, { note })).data,
  setStage: async (jobId: string, stageId: string, note?: string) => (await api.post(`${P}/jobs/${jobId}/stage`, { stageId, note })).data,
  // takvim
  appointments: async (params: { from?: string; to?: string; assigneeId?: string; jobId?: string; quoteId?: string }) =>
    (await api.get<Appointment[]>(`${P}/appointments`, { params })).data,
  members: async () => (await api.get<{ id: string; name: string }[]>(`${P}/appointments/members`)).data,
  mine: async (from: string, to: string) => (await api.get<Appointment[]>(`${P}/appointments/mine`, { params: { from, to } })).data,
  createAppointment: async (body: AppointmentInput) =>
    (await api.post<{ appointment: Appointment; conflicts: AppointmentConflict[] }>(`${P}/appointments`, body)).data,
  updateAppointment: async (id: string, body: AppointmentInput) =>
    (await api.patch<{ appointment: Appointment; conflicts: AppointmentConflict[] }>(`${P}/appointments/${id}`, body)).data,
  removeAppointment: async (id: string) => void (await api.delete(`${P}/appointments/${id}`)),
};
