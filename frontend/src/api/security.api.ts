import { api } from './client';

/** Kimlik ve hesap güvenliği uçları (docs/GUVENLIK.md). */
export interface SecurityStatus {
  email: string;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  recoveryCodesLeft: number;
}

export interface TwoFactorSetup {
  /** Kimlik doğrulayıcı uygulamaya elle girilen gizli anahtar (base32). */
  secret: string;
  /** QR içeriği olan otpauth:// adresi (QR çizilmez; metin olarak gösterilir). */
  otpauthUri: string;
  issuer: string;
}

export interface PlatformSecurity {
  mail: { configured: boolean; provider: 'smtp' | 'log' };
  owners: { id: string; fullName: string; email: string; emailVerified: boolean; twoFactorEnabled: boolean }[];
  totalAccounts: number;
  unverifiedAccounts: number;
  twoFactorAccounts: number;
}

export const security = {
  status: async () => (await api.get<SecurityStatus>('/auth/security')).data,
  forgotPassword: async (email: string) => (await api.post<{ ok: true; message: string }>('/auth/forgot-password', { email })).data,
  resetPassword: async (token: string, newPassword: string) => (await api.post('/auth/reset-password', { token, newPassword })).data,
  verifyEmail: async (token: string) => (await api.post('/auth/verify-email', { token })).data,
  resendVerification: async () => (await api.post<{ ok: true; alreadyVerified: boolean }>('/auth/email/resend')).data,
  changePassword: async (currentPassword: string, newPassword: string, revokeOthers: boolean) =>
    (await api.post<{ ok: true; revokedSessions: number }>('/auth/change-password', { currentPassword, newPassword, revokeOthers })).data,
  twoFactorSetup: async (password: string) => (await api.post<TwoFactorSetup>('/auth/2fa/setup', { password })).data,
  twoFactorEnable: async (code: string) => (await api.post<{ recoveryCodes: string[] }>('/auth/2fa/enable', { code })).data,
  twoFactorDisable: async (password: string, code: string) => (await api.post('/auth/2fa/disable', { password, code })).data,
  recoveryCodes: async (password: string, code: string) =>
    (await api.post<{ recoveryCodes: string[] }>('/auth/2fa/recovery-codes', { password, code })).data,
  platform: async () => (await api.get<PlatformSecurity>('/platform/security')).data,
  resetUserTwoFactor: async (userId: string) => (await api.post(`/platform/security/users/${userId}/reset-2fa`)).data,
};
