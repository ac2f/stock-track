import axios from 'axios';
import { api, API_URL, tokenStore } from './client';
import type { AuthUser } from '../types';

interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

/** Cihaz limiti dolduğunda (409 DEVICE_LIMIT) ikinci denemede kapatılacak oturumlar. */
export interface LoginOptions {
  revokeOwnOthers?: boolean;
  revokeSessionIds?: string[];
}

/** Parola doğru ama iki adımlı doğrulama açık: oturum yok, yalnız kısa ömürlü ara belirteç. */
interface TwoFactorChallenge {
  twoFactorRequired: true;
  twoFactorToken: string;
}

/** Girişin sonucu: oturum açıldı ya da ikinci adım (kod) gerekiyor. */
export type LoginOutcome = { kind: 'ok'; user: AuthUser } | { kind: 'twoFactor'; token: string };

export async function login(
  email: string,
  password: string,
  options: LoginOptions = {},
): Promise<LoginOutcome> {
  const { data } = await api.post<LoginResponse | TwoFactorChallenge>('/auth/login', {
    email,
    password,
    ...options,
  });
  if ('twoFactorRequired' in data) return { kind: 'twoFactor', token: data.twoFactorToken };
  tokenStore.set(data.accessToken, data.refreshToken);
  return { kind: 'ok', user: data.user };
}

/** İkinci adım: TOTP kodu ya da kurtarma kodu. Cihaz limiti 409 çıkarsa kod yeniden istenmez (code boş gidebilir). */
export async function loginSecondStep(
  twoFactorToken: string,
  code: string | undefined,
  options: LoginOptions = {},
): Promise<AuthUser> {
  const { data } = await api.post<LoginResponse>('/auth/2fa/login', { twoFactorToken, code, ...options });
  tokenStore.set(data.accessToken, data.refreshToken);
  return data.user;
}

export async function fetchMe(): Promise<AuthUser> {
  const { data } = await api.get<AuthUser>('/auth/me');
  return data;
}

export function logout(): void {
  // Bu cihazın oturumu sunucuda da kapansın (cihaz hakkı boşalsın); yanıt beklenmez.
  const refreshToken = tokenStore.refresh;
  // Düz istek: çevrimdışı kuyruğa girmesin, 401 yenileme döngüsünü tetiklemesin.
  if (refreshToken) void axios.post(`${API_URL}/auth/logout`, { refreshToken }).catch(() => undefined);
  tokenStore.clear();
}
