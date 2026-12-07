/**
 * Müşteriye giden işlemsel iş-durumu bildirimleri (REHBER › Müşteri bildirimleri, ISLETIM › E-posta ve WhatsApp).
 * Bunlar TİCARİ OLMAYAN bilgilendirmelerdir (teklifiniz hazır, işiniz üretimde ...). Reklam/kampanya göndermek
 * için kullanılmaz: ticari ileti izni (İYS) yükümlülüğü doğmasın diye türler yalnız iş olaylarına bağlıdır.
 */
export const NOTICE_CHANNELS = ['email', 'whatsapp'] as const;
export type NoticeChannel = (typeof NOTICE_CHANNELS)[number];

export const NOTICE_CHANNEL_LABELS: Record<NoticeChannel, string> = { email: 'E-posta', whatsapp: 'WhatsApp' };

export enum CustomerNoticeType {
  QUOTE_SENT = 'quote_sent',
  QUOTE_ACCEPTED = 'quote_accepted',
  JOB_QUEUED = 'job_queued',
  JOB_STARTED = 'job_started',
  JOB_STAGE = 'job_stage',
  JOB_READY = 'job_ready',
  JOB_DELIVERED = 'job_delivered',
  APPOINTMENT_CREATED = 'appointment_created',
  APPOINTMENT_REMINDER = 'appointment_reminder',
  APPOINTMENT_CHANGED = 'appointment_changed',
  APPOINTMENT_CANCELLED = 'appointment_cancelled',
  PAYMENT_RECEIVED = 'payment_received',
  DEBT_DUE_SOON = 'debt_due_soon',
  DEBT_OVERDUE = 'debt_overdue',
}

export const NOTICE_TYPES = Object.values(CustomerNoticeType) as CustomerNoticeType[];

/** Şablonda kullanılabilen değişkenler ({musteri} gibi). */
export const TEMPLATE_VARS = ['musteri', 'isletme', 'is_no', 'durum', 'tarih', 'tutar', 'takip_linki'] as const;
export type TemplateVar = (typeof TEMPLATE_VARS)[number];
export type TemplateValues = Partial<Record<TemplateVar, string>>;

export const TEMPLATE_VAR_HINTS: Record<TemplateVar, string> = {
  musteri: 'Müşterinin adı',
  isletme: 'İşletmenin adı',
  is_no: 'Teklif numarası ya da iş kodu',
  durum: 'Yeni durum / aşama adı',
  tarih: 'İlgili tarih (randevu, vade, ödeme)',
  tutar: 'Tutar (ödeme, borç, teklif)',
  takip_linki: 'Müşterinin takip bağlantısı (varsa)',
};

export interface NoticeTypeInfo {
  type: CustomerNoticeType;
  label: string;
  description: string;
  /** Varsayılan e-posta konusu. */
  subject: string;
  /** Varsayılan gövde (her iki kanal için ortak başlangıç metni). */
  body: string;
}

const NOTE = 'Bu mesaj bilgilendirme amaçlıdır.';

export const NOTICE_TYPE_INFO: Record<CustomerNoticeType, NoticeTypeInfo> = {
  [CustomerNoticeType.QUOTE_SENT]: {
    type: CustomerNoticeType.QUOTE_SENT,
    label: 'Teklif hazır / gönderildi',
    description: 'Teklif "gönderildi" durumuna alınınca.',
    subject: '{isletme}: {is_no} numaralı teklifiniz hazır',
    body: 'Merhaba {musteri}, {is_no} numaralı teklifiniz hazırlandı. Tutar: {tutar}. {takip_linki}',
  },
  [CustomerNoticeType.QUOTE_ACCEPTED]: {
    type: CustomerNoticeType.QUOTE_ACCEPTED,
    label: 'Teklif onaylandı',
    description: 'Teklif "kabul edildi" durumuna alınınca.',
    subject: '{isletme}: {is_no} numaralı teklifiniz onaylandı',
    body: 'Merhaba {musteri}, {is_no} numaralı teklifiniz onaylandı, teşekkür ederiz. {takip_linki}',
  },
  [CustomerNoticeType.JOB_QUEUED]: {
    type: CustomerNoticeType.JOB_QUEUED,
    label: 'İş kuyruğa alındı',
    description: 'Müşteriye ait iş üretim kuyruğuna eklenince.',
    subject: '{isletme}: işiniz kuyruğa alındı ({is_no})',
    body: 'Merhaba {musteri}, {is_no} numaralı işiniz kuyruğa alındı. {takip_linki}',
  },
  [CustomerNoticeType.JOB_STARTED]: {
    type: CustomerNoticeType.JOB_STARTED,
    label: 'Üretime başlandı',
    description: 'İş "işleniyor" durumuna alınınca.',
    subject: '{isletme}: işiniz üretime başladı ({is_no})',
    body: 'Merhaba {musteri}, {is_no} numaralı işinizin üretimine başlandı. {takip_linki}',
  },
  [CustomerNoticeType.JOB_STAGE]: {
    type: CustomerNoticeType.JOB_STAGE,
    label: 'Aşama değişti',
    description: 'İşin aşaması (tasarım, onay, üretim, montaj ...) değişince.',
    subject: '{isletme}: işinizin durumu "{durum}" oldu ({is_no})',
    body: 'Merhaba {musteri}, {is_no} numaralı işiniz "{durum}" aşamasına geçti. {takip_linki}',
  },
  [CustomerNoticeType.JOB_READY]: {
    type: CustomerNoticeType.JOB_READY,
    label: 'Hazır / teslime hazır',
    description: 'İş tamamlandı olarak işaretlenince.',
    subject: '{isletme}: işiniz hazır ({is_no})',
    body: 'Merhaba {musteri}, {is_no} numaralı işiniz hazır, teslim alabilirsiniz. {takip_linki}',
  },
  [CustomerNoticeType.JOB_DELIVERED]: {
    type: CustomerNoticeType.JOB_DELIVERED,
    label: 'Teslim edildi',
    description: 'İş "Teslim" aşamasına alınınca ya da teslim randevusu tamamlanınca.',
    subject: '{isletme}: işiniz teslim edildi ({is_no})',
    body: 'Merhaba {musteri}, {is_no} numaralı işiniz teslim edildi. Bizi tercih ettiğiniz için teşekkür ederiz.',
  },
  [CustomerNoticeType.APPOINTMENT_CREATED]: {
    type: CustomerNoticeType.APPOINTMENT_CREATED,
    label: 'Randevu oluşturuldu',
    description: 'Müşterinin işine ya da teklifine bağlı keşif/montaj/teslim randevusu eklenince.',
    subject: '{isletme}: randevunuz oluşturuldu ({tarih})',
    body: 'Merhaba {musteri}, {tarih} için {durum} randevunuz oluşturuldu. ({is_no})',
  },
  [CustomerNoticeType.APPOINTMENT_REMINDER]: {
    type: CustomerNoticeType.APPOINTMENT_REMINDER,
    label: 'Randevu hatırlatması (1 gün önce)',
    description: 'Randevudan bir gün önce, bir kez.',
    subject: '{isletme}: yarınki randevunuzu hatırlatırız ({tarih})',
    body: 'Merhaba {musteri}, {tarih} tarihli {durum} randevunuzu hatırlatırız. ({is_no})',
  },
  [CustomerNoticeType.APPOINTMENT_CHANGED]: {
    type: CustomerNoticeType.APPOINTMENT_CHANGED,
    label: 'Randevu değişti',
    description: 'Randevunun saati ya da adresi değişince.',
    subject: '{isletme}: randevunuz değişti ({tarih})',
    body: 'Merhaba {musteri}, {durum} randevunuz güncellendi. Yeni zaman: {tarih}. ({is_no})',
  },
  [CustomerNoticeType.APPOINTMENT_CANCELLED]: {
    type: CustomerNoticeType.APPOINTMENT_CANCELLED,
    label: 'Randevu iptal edildi',
    description: 'Randevu iptal edilince.',
    subject: '{isletme}: randevunuz iptal edildi',
    body: 'Merhaba {musteri}, {tarih} tarihli {durum} randevunuz iptal edildi. Yeni zaman için bizimle iletişime geçebilirsiniz.',
  },
  [CustomerNoticeType.PAYMENT_RECEIVED]: {
    type: CustomerNoticeType.PAYMENT_RECEIVED,
    label: 'Ödeme alındı',
    description: 'Müşteriden tahsilat kaydedilince (makbuz bilgisi).',
    subject: '{isletme}: ödemeniz alındı ({tutar})',
    body: `Merhaba {musteri}, {tarih} tarihinde {tutar} tutarındaki ödemeniz alındı, teşekkür ederiz. ${NOTE} Mali değeri yoktur; resmî belge yerine geçmez.`,
  },
  [CustomerNoticeType.DEBT_DUE_SOON]: {
    type: CustomerNoticeType.DEBT_DUE_SOON,
    label: 'Vadesi yaklaşan borç',
    description: 'Taksit vadesine 3 gün kala, bir kez.',
    subject: '{isletme}: ödeme vadeniz yaklaşıyor ({tarih})',
    body: 'Merhaba {musteri}, {tarih} tarihinde vadesi gelen {tutar} tutarında ödemenizi hatırlatırız. {takip_linki}',
  },
  [CustomerNoticeType.DEBT_OVERDUE]: {
    type: CustomerNoticeType.DEBT_OVERDUE,
    label: 'Vadesi geçen borç',
    description: 'Vadesi geçmiş ödenmemiş taksit için haftada en çok bir kez.',
    subject: '{isletme}: vadesi geçen ödemeniz var ({tutar})',
    body: 'Merhaba {musteri}, {tarih} tarihinde vadesi gelen {tutar} tutarındaki ödemeniz henüz alınmadı. Ödemeyi yaptıysanız bu mesajı dikkate almayın. {takip_linki}',
  },
};

export function isNoticeType(v: unknown): v is CustomerNoticeType {
  return typeof v === 'string' && (NOTICE_TYPES as string[]).includes(v);
}

export function isNoticeChannel(v: unknown): v is NoticeChannel {
  return typeof v === 'string' && (NOTICE_CHANNELS as readonly string[]).includes(v);
}

/** Gönderim günlüğü durumları. */
export type NoticeStatus = 'pending' | 'retry' | 'sent' | 'failed' | 'skipped';

/** Atlama nedenleri (günlükte görünür, makine kodu + Türkçe açıklama). */
export const SKIP_REASONS = {
  no_contact: 'Müşterinin bu kanal için e-posta/telefon bilgisi yok.',
  invalid_contact: 'Müşterinin e-posta/telefon bilgisi geçersiz.',
  opted_out: 'Müşteri bu kanaldan bildirimleri kapatmış.',
  not_configured: 'Kanal yapılandırılmamış (SMTP / WhatsApp kimliği tanımlı değil).',
  no_template: 'WhatsApp için onaylı şablon adı tanımlı değil ve 24 saatlik serbest mesaj penceresi yok.',
  daily_limit: 'İşletmenin günlük bildirim sınırı doldu.',
} as const;
export type SkipReason = keyof typeof SKIP_REASONS;
