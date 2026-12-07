import { Logger } from '@nestjs/common';
import { MailMessage, MailTransport } from './mail.types';

/**
 * Geliştirme sağlayıcısı: iletiyi günlüğe yazar. ÜRETİMDE gövde (şifre sıfırlama bağlantısı gibi gizli
 * içerik) günlüğe YAZILMAZ; yalnız alıcı ve konu. Üretimde e-posta için SMTP yapılandırılmalıdır.
 */
export class LogMailer implements MailTransport {
  readonly kind = 'log' as const;
  private readonly logger = new Logger('LogMailer');

  constructor(private readonly production: boolean) {}

  async send(msg: MailMessage): Promise<void> {
    if (this.production) {
      this.logger.warn(`E-posta gönderilmedi (SMTP yapılandırılmamış): ${msg.to} — ${msg.subject}`);
      return;
    }
    this.logger.log(`E-posta (geliştirme günlüğü) → ${msg.to}\nKonu: ${msg.subject}\n${msg.text}`);
  }
}
