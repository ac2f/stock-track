import { api } from './client';

export type NoticeChannel = 'email' | 'whatsapp';

export interface ChannelSetting {
  enabled: boolean;
  template: string | null;
  subject: string | null;
  waTemplateName: string | null;
  waTemplateLang: string;
  waTemplateParams: string[];
}

export interface NoticeTypeRow {
  type: string;
  label: string;
  description: string;
  defaultSubject: string;
  defaultBody: string;
  channels: Record<NoticeChannel, ChannelSetting>;
}

export interface NoticeChannelStatus {
  email: { ready: boolean; provider: 'smtp' | 'log' };
  whatsapp: {
    ready: boolean;
    source: 'shop' | 'system' | 'none';
    systemConfigured: boolean;
    own: { phoneNumberId: string; tokenSet: boolean; tokenHint: string | null } | null;
  };
}

export interface NoticeMatrix {
  types: NoticeTypeRow[];
  vars: { key: string; hint: string }[];
  channelStatus: NoticeChannelStatus;
  dailyLimit: { limit: number | null; used: number };
}

export interface MatrixItem {
  type: string;
  channel: NoticeChannel;
  enabled: boolean;
  template?: string | null;
  subject?: string | null;
  waTemplateName?: string | null;
  waTemplateLang?: string | null;
  waTemplateParams?: string[] | null;
}

export interface NoticeLogRow {
  id: string;
  type: string;
  typeLabel: string;
  channel: NoticeChannel;
  recipient: string | null;
  status: 'pending' | 'retry' | 'sent' | 'failed' | 'skipped';
  error: string | null;
  attempts: number;
  isTest: boolean;
  createdAt: string;
  sentAt: string | null;
}

export interface WaLink {
  type: string;
  typeLabel: string;
  customerName: string | null;
  phone: string | null;
  text: string;
  url: string;
}

export interface PlatformChannels {
  email: { configured: boolean; provider: 'smtp' | 'log' };
  whatsapp: { configured: boolean; apiVersion: string };
  publicApiUrl: string;
}

export const customerNoticesApi = {
  matrix: async () => (await api.get<NoticeMatrix>('/customer-notices/matrix')).data,
  saveMatrix: async (items: MatrixItem[]) => (await api.put<NoticeMatrix>('/customer-notices/matrix', { items })).data,
  log: async (status?: string) => (await api.get<NoticeLogRow[]>('/customer-notices/log', { params: { limit: 100, ...(status ? { status } : {}) } })).data,
  whatsapp: async () => (await api.get<NoticeChannelStatus>('/customer-notices/whatsapp')).data,
  saveWhatsapp: async (phoneNumberId: string, token: string) => (await api.put<NoticeChannelStatus>('/customer-notices/whatsapp', { phoneNumberId, token })).data,
  removeWhatsapp: async () => (await api.delete<NoticeChannelStatus>('/customer-notices/whatsapp')).data,
  test: async (type: string, channel: NoticeChannel, to?: string) => (await api.post<NoticeLogRow>('/customer-notices/test', { type, channel, ...(to ? { to } : {}) })).data,
  waLink: async (relatedType: 'quote' | 'job', relatedId: string) =>
    (await api.get<WaLink>('/customer-notices/wa-link', { params: { relatedType, relatedId } })).data,
  platformChannels: async () => (await api.get<PlatformChannels>('/platform/notification-channels')).data,
};

/** Durum etiketi (günlük). */
export const NOTICE_STATUS_LABELS: Record<NoticeLogRow['status'], string> = {
  pending: 'Bekliyor',
  retry: 'Yeniden denenecek',
  sent: 'Gönderildi',
  failed: 'Başarısız',
  skipped: 'Atlandı',
};

/** Matristeki bir satırın değişip değişmediği (kaydet düğmesi için). */
export function matrixDirty(a: NoticeTypeRow[], b: NoticeTypeRow[]): boolean {
  return JSON.stringify(a.map((t) => t.channels)) !== JSON.stringify(b.map((t) => t.channels));
}

/** Matristen sunucuya gidecek satırlar: her tür × kanal. */
export function matrixItems(rows: NoticeTypeRow[]): MatrixItem[] {
  return rows.flatMap((t) =>
    (['email', 'whatsapp'] as NoticeChannel[]).map((channel) => {
      const c = t.channels[channel];
      return {
        type: t.type,
        channel,
        enabled: c.enabled,
        template: c.template?.trim() || null,
        subject: channel === 'email' ? c.subject?.trim() || null : null,
        waTemplateName: channel === 'whatsapp' ? c.waTemplateName?.trim() || null : null,
        waTemplateLang: channel === 'whatsapp' ? c.waTemplateLang || 'tr' : null,
        waTemplateParams: channel === 'whatsapp' ? c.waTemplateParams : null,
      };
    }),
  );
}
