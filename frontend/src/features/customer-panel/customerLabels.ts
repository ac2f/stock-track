import { formatMoney } from '../../lib/format';
import type { PanelRequest } from '../../api/customerPanel.api';

/** Müşteri panelinde durum adları ve renkleri (yalnız arayüz; sunucu ham durum döner). */

export const REQUEST_STATUS: Record<string, { label: string; tone: string }> = {
  new: { label: 'Gönderildi', tone: 'bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-200' },
  seen: { label: 'İşletme gördü', tone: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200' },
  quoted: { label: 'Teklif hazır', tone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200' },
  declined: { label: 'Yanıtlanamadı', tone: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200' },
  cancelled: { label: 'İptal edildi', tone: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200' },
};

export const QUOTE_STATUS: Record<string, { label: string; tone: string }> = {
  sent: { label: 'Yanıtınızı bekliyor', tone: 'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200' },
  accepted: { label: 'Onayladınız', tone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200' },
  rejected: { label: 'Reddettiniz', tone: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200' },
  expired: { label: 'Süresi doldu', tone: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200' },
  converted: { label: 'Siparişe döndü', tone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200' },
};

export const JOB_STATUS: Record<string, string> = {
  pending: 'Sırada',
  in_progress: 'Üretimde',
  completed: 'Hazır',
  cancelled: 'İptal',
};

export const ACTION_LABEL: Record<string, string> = {
  accepted: 'Onaylandı',
  rejected: 'Reddedildi',
  revision: 'Revizyon istendi',
};

/** Telefon alanı: yalnız rakam ve +, boşluk gibi biçim karakterleri serbest. */
export function validPhone(v: string): boolean {
  return v.replace(/\D/g, '').length >= 10;
}

/** Talebin durum yazısı: teklif açılmış ama henüz gönderilmemişse "hazır" denmez. */
export function requestLabel(r: Pick<PanelRequest, 'status' | 'quote'>): string {
  if (r.status === 'quoted' && r.quote?.status === 'preparing') return 'Teklif hazırlanıyor';
  // İşletme açtığı teklifi sildiyse ortada hazır bir teklif yoktur.
  if (r.status === 'quoted' && !r.quote) return REQUEST_STATUS.seen.label;
  return REQUEST_STATUS[r.status]?.label ?? r.status;
}

/** Talep ayrıntısındaki teklif satırı. Sunucu gönderilmemiş teklifte yalnız 'preparing' döner (numara ve tutar yok). */
export function requestQuoteText(q: NonNullable<PanelRequest['quote']>): string {
  if (q.quoteNo == null || q.total == null) return 'İşletme teklifinizi hazırlıyor.';
  const line = `Teklif ${q.quoteNo}: ${formatMoney(q.total, q.currency ?? undefined)}`;
  return q.status === 'sent' ? `${line} — "Tekliflerim" sekmesinden yanıtlayın.` : `${line} (${QUOTE_STATUS[q.status]?.label ?? q.status})`;
}
