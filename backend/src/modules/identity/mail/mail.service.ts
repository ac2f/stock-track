import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LogMailer } from './log-mailer';
import { MailMessage, MailTransport, SmtpSettings } from './mail.types';
import { SmtpMailer } from './smtp-client';

/** SMTP_* ortam değişkenlerinden ayarlar; SMTP_HOST yoksa null (LogMailer kullanılır). */
export function smtpSettingsFromEnv(env: NodeJS.ProcessEnv): SmtpSettings | null {
  const host = (env.SMTP_HOST ?? '').trim();
  if (!host) return null;
  const secure = (env.SMTP_SECURE ?? '').toLowerCase() === 'true';
  const user = env.SMTP_USER ?? '';
  return {
    host,
    port: Number(env.SMTP_PORT) || (secure ? 465 : 587),
    secure,
    // Kimlik bilgisi varsa düz bağlantıda gönderilmez: STARTTLS zorunlu (SMTP_REQUIRE_TLS=false ile gevşetilir).
    requireStarttls: (env.SMTP_REQUIRE_TLS ?? (user ? 'true' : 'false')).toLowerCase() !== 'false',
    user,
    password: env.SMTP_PASSWORD ?? '',
    from: (env.SMTP_FROM ?? '').trim() || (user.includes('@') ? user : `no-reply@${host}`),
    rejectUnauthorized: (env.SMTP_TLS_REJECT_UNAUTHORIZED ?? 'true').toLowerCase() !== 'false',
    timeoutMs: Number(env.SMTP_TIMEOUT_MS) || 15_000,
  };
}

/**
 * E-posta gönderimi. Başarısız gönderim asıl işlemi BOZMAZ: hata yutulur, günlüğe yazılır, `false` döner.
 * Sağlayıcı: SMTP (SMTP_HOST doluysa) ya da LogMailer.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transport: MailTransport;

  constructor(config: ConfigService) {
    const smtp = smtpSettingsFromEnv(process.env);
    this.transport = smtp ? new SmtpMailer(smtp) : new LogMailer(config.get<string>('app.env') === 'production');
  }

  /** Sınama için sağlayıcıyı değiştirir. */
  useTransport(t: MailTransport): void {
    this.transport = t;
  }

  /** Platform'da "e-posta yapılandırılmamış" uyarısı için. */
  get configured(): boolean {
    return this.transport.kind === 'smtp';
  }

  get provider(): 'smtp' | 'log' {
    return this.transport.kind;
  }

  async send(msg: MailMessage): Promise<boolean> {
    try {
      await this.transport.send(msg);
      return true;
    } catch (err) {
      this.logger.warn(`E-posta gönderilemedi (${msg.subject}): ${(err as Error).message}`);
      return false;
    }
  }
}
