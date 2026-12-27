import type { IncomingRequest } from '../../api/customerRequests.api';

const STATUS_LABEL: Record<IncomingRequest['status'], string> = {
  new: 'Yeni',
  seen: 'Görüldü',
  converting: 'Çevriliyor',
  quoted: 'Teklif verildi',
  declined: 'Reddedildi',
  cancelled: 'Müşteri iptal etti',
};

const QUOTE_LABEL: Record<string, string> = {
  draft: 'taslak',
  sent: 'gönderildi',
  accepted: 'kabul edildi',
  rejected: 'reddedildi',
  expired: 'süresi doldu',
  converted: 'dönüştürüldü',
};

/** İşletmenin gördüğü talep durumu. Açılan teklif silindiyse ya da çevirme yarım kaldıysa talep yeniden yanıtlanabilir. */
export function incomingLabel(r: Pick<IncomingRequest, 'status' | 'canAnswer'>): string {
  if (r.canAnswer && r.status === 'quoted') return 'Teklifi silindi';
  if (r.canAnswer && r.status === 'converting') return 'Yarım kaldı';
  return STATUS_LABEL[r.status] ?? r.status;
}

export const quoteLabel = (status: string): string => QUOTE_LABEL[status] ?? status;
