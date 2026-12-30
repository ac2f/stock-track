import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, MoreThan, Not, Repository } from 'typeorm';
import { ShopContext } from '../../common/shop/shop-context';
import type { ShopAccessInfo } from '../shops/shop-access.service';
import { SettingsService } from '../settings/settings.service';
import { Notification } from './entities/notification.entity';
import { ALERT_EVENTS, AlertEvent } from './enums/alert-events';
import { NotificationChannel, NotificationType } from './enums/notification.enums';
import { NotificationTopic } from './enums/notification-topic';
import { NotificationsService } from './notifications.service';
import { NotificationRead } from './push/notification-read.entity';
import { canSeeAlerts, PushService } from './push/push.service';

export interface AlertInput {
  event: AlertEvent;
  subject: string;
  body: string;
  relatedId?: string;
  /** Uygulama içi adres. */
  link?: string | null;
}

/** İşletmeye gelen olay bildirimleri: seçime göre 🔔 kutusu + telefon ve/veya Telegram. */
@Injectable()
export class AlertsService {
  constructor(
    @InjectRepository(Notification) private readonly notifications: Repository<Notification>,
    @InjectRepository(NotificationRead) private readonly reads: Repository<NotificationRead>,
    private readonly notifier: NotificationsService,
    private readonly settings: SettingsService,
    private readonly push: PushService,
  ) {}

  /** Çağıran işletmenin bağlamında çalıştırır. */
  async raise(a: AlertInput): Promise<void> {
    const shopId = ShopContext.requireShopId();
    const pref = (await this.settings.getAlerts())[a.event];
    if (!pref.app && !pref.telegram) return;
    const channels = pref.telegram
      ? [NotificationChannel.LOG, NotificationChannel.TELEGRAM, NotificationChannel.WHATSAPP]
      : [NotificationChannel.LOG];
    const tasks: Promise<unknown>[] = [
      this.notifier.notify({
        type: NotificationType.GENERIC,
        subject: a.subject,
        body: a.body,
        topic: NotificationTopic.SALES,
        relatedType: a.event.startsWith('quote_') ? 'quote' : 'customer-request',
        relatedId: a.relatedId,
        channels,
        event: pref.app ? a.event : undefined,
        link: a.link ?? undefined,
      }),
    ];
    if (pref.app) tasks.push(this.push.send(shopId, { title: a.subject, body: a.body, link: a.link, tag: a.relatedId }));
    await Promise.all(tasks);
  }

  async inbox(shop: ShopAccessInfo, userId: string) {
    if (!canSeeAlerts(shop)) return { items: [], unread: 0 };
    const where = { event: Not(IsNull()), channel: NotificationChannel.LOG };
    const read = await this.reads.findOne({ where: { userId, shopId: shop.shopId } });
    const [items, unread] = await Promise.all([
      this.notifications.find({
        where,
        order: { createdAt: 'DESC' },
        take: 30,
        select: { id: true, event: true, subject: true, body: true, link: true, createdAt: true },
      }),
      this.notifications.count({ where: read ? { ...where, createdAt: MoreThan(read.readAt) } : where }),
    ]);
    return { items: items.map((n) => ({ ...n, unread: !read || n.createdAt > read.readAt })), unread };
  }

  async markRead(shopId: string, userId: string): Promise<void> {
    await this.reads.upsert({ userId, shopId, readAt: new Date() }, ['userId', 'shopId']);
  }

  async prefs() {
    const prefs = await this.settings.getAlerts();
    return ALERT_EVENTS.map(({ key, label, hint }) => ({ key, label, hint, ...prefs[key] }));
  }

  async updatePrefs(patch: Record<string, { app?: boolean; telegram?: boolean }>) {
    await this.settings.updateAlerts(patch);
    return this.prefs();
  }
}
