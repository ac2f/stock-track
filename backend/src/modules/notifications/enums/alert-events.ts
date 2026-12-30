/** İşletmeye gelen olay bildirimleri: her biri uygulamada (🔔 ve telefon bildirimi) ve Telegram'da ayrı açılıp kapanır. */
export const ALERT_EVENTS = [
  { key: 'quote_viewed', label: 'Müşteri teklifi görüntüledi', hint: 'İlk açılışta ve teklif değiştikten sonraki ilk açılışta', telegram: false },
  { key: 'quote_accepted', label: 'Müşteri teklifi onayladı', hint: 'Bağlantıdan ya da müşteri panelinden', telegram: true },
  { key: 'quote_revision', label: 'Müşteri değişiklik istedi', hint: 'Yazdığı istek bildirimde görünür', telegram: true },
  { key: 'quote_rejected', label: 'Müşteri teklifi reddetti', hint: 'Yazdıysa nedeni de görünür', telegram: true },
  { key: 'quote_note', label: 'Müşteri not bıraktı', hint: 'Yanıt vermeden soru ya da not yazdı', telegram: true },
  { key: 'quote_unanswered', label: 'Teklif yanıtsız kaldı', hint: '3. ve 7. günde', telegram: true },
  { key: 'customer_request', label: 'Müşteri talepleri ve provalar', hint: 'Yeni talep, vitrin isteği, hesap bağlama, prova yanıtı', telegram: true },
] as const;

export type AlertEvent = (typeof ALERT_EVENTS)[number]['key'];
export interface AlertChoice {
  app: boolean;
  telegram: boolean;
}
export type AlertPrefs = Record<AlertEvent, AlertChoice>;

export const isAlertEvent = (v: unknown): v is AlertEvent => ALERT_EVENTS.some((e) => e.key === v);

/** Kayıtlı seçimler + varsayılanlar; bilinmeyen olay ve bozuk değer atılır. */
export function resolveAlerts(stored: unknown): AlertPrefs {
  const src = (stored && typeof stored === 'object' ? stored : {}) as Record<string, Partial<AlertChoice> | undefined>;
  const out = {} as AlertPrefs;
  for (const e of ALERT_EVENTS) {
    const s = src[e.key];
    out[e.key] = {
      app: typeof s?.app === 'boolean' ? s.app : true,
      telegram: typeof s?.telegram === 'boolean' ? s.telegram : e.telegram,
    };
  }
  return out;
}
