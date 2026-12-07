import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { MailService } from '../../identity/mail/mail.service';
import { isReplicaRole } from '../../sync/sync-role';
import { ShopAccessService } from '../../shops/shop-access.service';
import { Shop } from '../../shops/entities/shop.entity';
import { SubscriptionReminder } from '../entities/subscription-reminder.entity';
import { NotificationType } from '../enums/notification.enums';
import { NotificationsService } from '../notifications.service';

const DAY = 86_400_000;
const TIME_ZONE = process.env.SUBSCRIPTION_REMINDER_TZ || 'Europe/Istanbul';

/** Eşikler (gün kala). Küçükten büyüğe: kalan gün hangi eşiğe girdiyse o gönderilir. */
export const REMINDER_THRESHOLDS = [1, 7, 14] as const;

export type ReminderKind = 'd14' | 'd7' | 'd1' | 'expired';

/** Bugünün tarihi (YYYY-AA-GG), işletmenin saat diliminde. */
export function localToday(now: Date = new Date(), tz: string = TIME_ZONE): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Bitiş gününe kalan gün (bitiş günü DAHİL kullanılır: bugün = 0, dün = -1). */
export function daysLeft(until: string, today: string): number {
  return Math.round((Date.parse(until.slice(0, 10)) - Date.parse(today)) / DAY);
}

/**
 * Bu işletme için şimdi gönderilmesi gereken eşik: kalan gün ≤ 14/7/1 olan EN KÜÇÜK eşik; bitişten sonra 'expired'.
 * Zamanlayıcı birkaç gün çalışmadıysa atlanan eşikler değil, yalnız güncel olan gider.
 */
export function dueKind(left: number): ReminderKind | null {
  if (left < 0) return 'expired';
  for (const t of REMINDER_THRESHOLDS) if (left <= t) return `d${t}` as ReminderKind;
  return null;
}

export function reminderKey(shopId: string, kind: ReminderKind, until: string): string {
  return `${shopId}:${kind}:${until.slice(0, 10)}`;
}

export function reminderTexts(shopName: string, kind: ReminderKind, until: string, left: number) {
  const date = until.slice(0, 10);
  if (kind === 'expired') {
    return {
      subject: `Kiralama süreniz doldu: ${shopName}`,
      body:
        `"${shopName}" işletmesinin kiralama süresi ${date} tarihinde doldu. Verilerinizi görüntüleyebilirsiniz, ` +
        'ancak süre uzatılana kadar değişiklik yapılamaz. Süreyi uzatmak için sistem yöneticisiyle iletişime geçin.',
    };
  }
  const when = left <= 0 ? 'bugün' : left === 1 ? 'yarın' : `${left} gün sonra`;
  return {
    subject: `Kiralama süreniz ${when} bitiyor: ${shopName}`,
    body:
      `"${shopName}" işletmesinin kiralama süresi ${date} tarihinde (${when}) bitiyor. Kesinti yaşamamak için süreyi ` +
      'şimdiden uzatın; süre dolunca verileriniz görünür kalır ama değişiklik yapılamaz. Uzatmak için sistem yöneticisiyle iletişime geçin.',
  };
}

interface RecipientRow {
  email: string | null;
  full_name: string;
}

/**
 * Abonelik/lisans yenileme hatırlatması. Bitişe 14/7/1 gün kala ve süre dolunca işletme yöneticilerine e-posta +
 * uygulama içi bildirim (defter/Telegram: mevcut bildirim kanalı); her eşik işletme+bitiş tarihi başına TEK kez
 * (subscription_reminders tablosu; birden çok kopya çalışsa da tekil anahtar çifte gönderimi engeller).
 * Sistem sahibine günlük "yakında bitecekler" özeti e-postayla gider. SCHEDULER_ENABLED=false ise çalışmaz;
 * yerel sunucuda (replika) çalışmaz (merkez gönderir).
 */
@Injectable()
export class SubscriptionReminderScheduler {
  private readonly logger = new Logger(SubscriptionReminderScheduler.name);
  private readonly enabled: boolean;

  constructor(
    private readonly notifications: NotificationsService,
    private readonly shops: ShopAccessService,
    private readonly mail: MailService,
    @InjectRepository(SubscriptionReminder) private readonly reminders: Repository<SubscriptionReminder>,
    @InjectDataSource() private readonly dataSource: DataSource,
    configService: ConfigService,
  ) {
    this.enabled = configService.get<boolean>('scheduler.enabled') ?? true;
  }

  @Cron(process.env.SUBSCRIPTION_REMINDER_CRON || '30 9 * * *', { timeZone: TIME_ZONE })
  async handle(): Promise<void> {
    if (!this.enabled || isReplicaRole()) return;
    await this.run(new Date());
  }

  /** Sınama ve elle tetikleme için: verilen anın gününe göre çalıştırır. */
  async run(now: Date): Promise<{ sent: number; digest: boolean }> {
    const today = localToday(now);
    let sent = 0;
    const upcoming: { name: string; until: string; left: number }[] = [];
    await this.shops.forEachShop('Abonelik hatırlatması', async (shop) => {
      if (!shop.subscriptionUntil) return;
      const until = String(shop.subscriptionUntil).slice(0, 10);
      const left = daysLeft(until, today);
      if (left >= -7 && left <= 14) upcoming.push({ name: shop.name, until, left });
      const kind = dueKind(left);
      if (!kind) return;
      if (await this.remindShop(shop, kind, until, left)) sent++;
    });
    const digest = await this.sendOwnerDigest(today, upcoming);
    return { sent, digest };
  }

  /** Tek gönderim: önce tekil anahtarı yazar (kazanan gönderir), sonra gönderir. */
  private async remindShop(shop: Shop, kind: ReminderKind, until: string, left: number): Promise<boolean> {
    const key = reminderKey(shop.id, kind, until);
    const claimed = await this.claim({ key, shopId: shop.id, kind, subscriptionUntil: until });
    if (!claimed) return false;
    const { subject, body } = reminderTexts(shop.name, kind, until, left);
    const admins = (await this.dataSource.query(
      `SELECT u.email, u.full_name FROM shop_members m
         JOIN users u ON u.id = m.user_id AND u.deleted_at IS NULL
        WHERE m.shop_id = $1 AND m.is_admin`,
      [shop.id],
    )) as RecipientRow[];
    let mails = 0;
    for (const a of admins) {
      if (!a.email) continue;
      if (await this.mail.send({ to: a.email, subject, text: `Merhaba ${a.full_name},\n\n${body}\n\nStockTrack` })) mails++;
    }
    // Uygulama içi: işletmenin bildirim defteri (+ etkin kanallar). Hata akışı bozmaz.
    await this.notifications
      .notify({ type: NotificationType.GENERIC, subject, body, relatedType: 'subscription', relatedId: shop.id })
      .catch((err) => this.logger.warn(`Bildirim yazılamadı (${shop.name}): ${(err as Error).message}`));
    await this.reminders.update({ key }, { mailsSent: mails });
    this.logger.log(`Abonelik hatırlatması (${kind}) → "${shop.name}": ${mails} e-posta.`);
    return true;
  }

  private async sendOwnerDigest(today: string, upcoming: { name: string; until: string; left: number }[]): Promise<boolean> {
    if (!upcoming.length) return false;
    const claimed = await this.claim({ key: `owner:digest:${today}`, shopId: null, kind: 'digest', subscriptionUntil: today });
    if (!claimed) return false;
    const owners = (await this.dataSource.query(
      `SELECT email, full_name FROM users WHERE role = 'owner' AND deleted_at IS NULL AND email IS NOT NULL`,
    )) as RecipientRow[];
    const lines = upcoming
      .sort((a, b) => a.left - b.left)
      .map((u) => `- ${u.name}: ${u.until} (${u.left < 0 ? `${-u.left} gün önce doldu` : u.left === 0 ? 'bugün bitiyor' : `${u.left} gün kaldı`})`);
    const text = `Kiralaması yakında bitecek ya da yeni dolmuş işletmeler (${today}):\n\n${lines.join('\n')}\n\nStockTrack`;
    let n = 0;
    for (const o of owners) if (o.email && (await this.mail.send({ to: o.email, subject: `Yaklaşan kiralama bitişleri (${upcoming.length})`, text }))) n++;
    await this.reminders.update({ key: `owner:digest:${today}` }, { mailsSent: n });
    return true;
  }

  /** Tekil anahtarı yazar; zaten varsa (başkası gönderdi/gönderiyor) false. */
  private async claim(row: Pick<SubscriptionReminder, 'key' | 'shopId' | 'kind' | 'subscriptionUntil'>): Promise<boolean> {
    const res = await this.reminders
      .createQueryBuilder()
      .insert()
      .values(row)
      .orIgnore()
      .execute();
    return (res.raw as unknown[]).length > 0;
  }
}
