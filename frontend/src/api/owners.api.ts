import { api } from './client';
import type { BusinessRow, BusinessStatus } from './platform.api';

export interface OwnerRow {
  id: string;
  kind: 'person' | 'company';
  name: string;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  /** draft: var olan işletmeden türetildi, bakılmadı. */
  status: 'draft' | 'pending' | 'approved';
  note: string | null;
  userId: string | null;
  loginEmail: string | null;
  createdAt: string;
  shops: { id: string; name: string; status: BusinessStatus; isActive: boolean }[];
}
export type OwnerPatch = Partial<Pick<OwnerRow, 'kind' | 'name' | 'contactPerson' | 'phone' | 'email' | 'status' | 'note'>>;

export interface BusinessInfoPatch {
  name?: string;
  legalName?: string | null;
  contactPerson?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  province?: string | null;
  district?: string | null;
  addressLine?: string | null;
}

export const fetchOwners = async () => (await api.get<OwnerRow[]>('/platform/owners')).data;
export const createOwner = async (input: OwnerPatch) => (await api.post<OwnerRow>('/platform/owners', input)).data;
export const updateOwner = async (id: string, patch: OwnerPatch) => (await api.patch<OwnerRow>(`/platform/owners/${id}`, patch)).data;
export const mergeOwner = async (id: string, intoId: string) => (await api.post<OwnerRow>(`/platform/owners/${id}/merge`, { intoId })).data;
export const deleteOwner = async (id: string) => void (await api.delete(`/platform/owners/${id}`));

export const fetchBusiness = async (id: string) => (await api.get<BusinessRow>(`/platform/businesses/${id}`)).data;
export const assignOwner = async (id: string, ownerId: string) => void (await api.patch(`/platform/businesses/${id}/owner`, { ownerId }));
export const updateBusinessInfo = async (id: string, patch: BusinessInfoPatch) => (await api.patch<BusinessRow>(`/platform/businesses/${id}/info`, patch)).data;
export const removeBusiness = async (id: string, name: string) => (await api.post<BusinessRow>(`/platform/businesses/${id}/remove`, { name })).data;
export const restoreBusiness = async (id: string) => (await api.post<BusinessRow>(`/platform/businesses/${id}/restore`)).data;
/** Denetim kaydına düşsün diye; yanıtı kullanılmaz. */
export const logBusinessEnter = async (id: string) => void (await api.post(`/platform/businesses/${id}/enter`, {}, { silent: true }));
