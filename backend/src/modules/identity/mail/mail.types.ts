export interface MailMessage {
  to: string;
  subject: string;
  /** Düz metin gövde (UTF-8). */
  text: string;
  /** Gönderen görünen adı (adres sabit kalır: SMTP_FROM). Müşteri bildirimlerinde işletme adı. */
  fromName?: string;
  /** Yanıt adresi (ör. işletmenin e-postası). */
  replyTo?: string;
  /** Ek başlıklar (List-Unsubscribe gibi). Ad ve değerde satır sonu olamaz. */
  headers?: Record<string, string>;
}

/** E-posta gönderim sağlayıcısı. Başarısızlıkta fırlatır; çağıran (MailService) yutar ve günlüğe yazar. */
export interface MailTransport {
  readonly kind: 'log' | 'smtp';
  send(msg: MailMessage): Promise<void>;
}

export interface SmtpSettings {
  host: string;
  port: number;
  /** true: örtük TLS (SMTPS, 465). false: düz bağlantı, sunucu sunuyorsa STARTTLS. */
  secure: boolean;
  /** STARTTLS zorunlu mu? (öntanımlı: sunucu sunuyorsa kullan; zorunluysa sunmazsa gönderim reddedilir) */
  requireStarttls: boolean;
  user: string;
  password: string;
  from: string;
  /** Sertifika denetimi (öntanımlı açık). Yalnız iç ağdaki kendi imzalı sertifika için kapatılır. */
  rejectUnauthorized: boolean;
  timeoutMs: number;
}
