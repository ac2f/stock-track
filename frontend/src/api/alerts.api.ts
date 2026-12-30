import { api } from './client';

export interface AlertItem {
  id: string;
  event: string;
  subject: string | null;
  body: string;
  link: string | null;
  createdAt: string;
  unread: boolean;
}

export interface AlertPref {
  key: string;
  label: string;
  hint: string;
  app: boolean;
  telegram: boolean;
}

export interface PushKeys {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** İşletmeye gelen müşteri olayları (🔔 kutusu) ve telefon bildirimi. */
export const alertsApi = {
  inbox: async () => (await api.get<{ items: AlertItem[]; unread: number }>('/alerts')).data,
  read: async () => void (await api.post('/alerts/read')),
  prefs: async () => (await api.get<AlertPref[]>('/alerts/prefs')).data,
  savePrefs: async (prefs: Record<string, { app?: boolean; telegram?: boolean }>) => (await api.put<AlertPref[]>('/alerts/prefs', { prefs })).data,
  pushState: async (endpoint?: string) => (await api.get<{ key: string; on: boolean }>('/alerts/push', { params: { endpoint } })).data,
  subscribe: async (s: PushKeys) => void (await api.post('/alerts/push', s)),
  touch: async (s: PushKeys) => void (await api.post('/alerts/push/touch', s)),
  unsubscribe: async (endpoint: string) => void (await api.delete('/alerts/push', { data: { endpoint } })),
  test: async () => (await api.post<{ devices: number }>('/alerts/push/test')).data,
};
