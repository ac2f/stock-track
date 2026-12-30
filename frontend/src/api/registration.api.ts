import { api, tokenStore } from './client';

export interface BusinessLabel {
  id: string;
  name: string;
  description: string;
  sortOrder?: number;
  isActive?: boolean;
  shopCount?: number;
}

export interface RegistrationOptions {
  open: boolean;
  autoApprove: boolean;
  trialDays: number;
  /** Müşteri hesabı kaydı: açık / onaylı / kapalı. */
  customerRegistration?: 'open' | 'approval' | 'closed';
  labels: BusinessLabel[];
}

export interface RegisterInput {
  businessName: string;
  ownerName: string;
  /** Sahip şahıs mı firma mı? Firmada `companyName` ünvandır, `ownerName` yetkili kişi. */
  ownerKind?: 'person' | 'company';
  companyName?: string;
  /** İşletmenin telefonu sahibinkinden farklıysa. */
  businessPhone?: string;
  email: string;
  phone: string;
  password: string;
  province: string;
  district: string;
  addressLine?: string;
  description?: string;
  website?: string;
  labelIds: string[];
  acceptTerms: boolean;
  /** Kabul edilen yasal metinlerin kimlikleri (GET /legal/current). */
  acceptedLegal?: string[];
}

export interface RegistrationResult {
  status: 'pending' | 'active';
  message: string;
  shop: { id: string; name: string };
  auth?: { accessToken: string; refreshToken: string };
}

export async function fetchRegistrationOptions(): Promise<RegistrationOptions> {
  const { data } = await api.get<RegistrationOptions>('/registration/options');
  return data;
}

/** Kaydı yapar; hemen etkinleşirse oturum anahtarlarını saklar. */
export async function registerBusiness(input: RegisterInput): Promise<RegistrationResult> {
  const { data } = await api.post<RegistrationResult>('/registration', input);
  if (data.auth) tokenStore.set(data.auth.accessToken, data.auth.refreshToken);
  return data;
}

export type AddBusinessInput = Pick<RegisterInput, 'businessName' | 'province' | 'district' | 'addressLine' | 'businessPhone' | 'labelIds'>;

/** Var olan sahibin yeni işletmesi (uygulama içinden). */
export async function addBusiness(input: AddBusinessInput): Promise<RegistrationResult> {
  return (await api.post<RegistrationResult>('/my-businesses', input, { silent: true })).data;
}

export interface RegisterCustomerInput {
  accountType: 'individual' | 'corporate';
  fullName: string;
  companyName?: string;
  taxId?: string;
  taxOffice?: string;
  phone: string;
  email: string;
  password: string;
  province: string;
  district: string;
  addressLine?: string;
  acceptKvkk: boolean;
  /** Kabul edilen yayımlanmış müşteri metinleri. */
  acceptedLegal?: string[];
}

export interface CustomerRegistrationResult {
  status: 'pending' | 'active';
  message: string;
  auth?: { accessToken: string; refreshToken: string };
}

/** Müşteri hesabı kaydı (dükkân açılmaz); hemen etkinleşirse oturum anahtarları saklanır. */
export async function registerCustomer(input: RegisterCustomerInput): Promise<CustomerRegistrationResult> {
  const { data } = await api.post<CustomerRegistrationResult>('/customer-registration', input);
  if (data.auth) tokenStore.set(data.auth.accessToken, data.auth.refreshToken);
  return data;
}
