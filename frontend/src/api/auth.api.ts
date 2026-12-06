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

export async function login(
  email: string,
  password: string,
  options: LoginOptions = {},
): Promise<AuthUser> {
  const { data } = await api.post<LoginResponse>('/auth/login', {
    email,
    password,
    ...options,
  });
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
