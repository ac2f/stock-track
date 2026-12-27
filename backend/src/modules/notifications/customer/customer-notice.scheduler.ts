import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ShopContext } from '../../../common/shop/shop-context';
import { ShopAccessService } from '../../shops/shop-access.service';
import { isReplicaRole } from '../../sync/sync-role';
import { localToday } from '../schedulers/subscription-reminder.scheduler';
import { CustomerNoticeType } from './customer-notice.types';
import { formatDateTr, formatMoney } from './customer-notice.util';
import { CustomerNoticeService } from './customer-notice.service';

const TIME_ZONE = process.env.SUBSCRIPTION_REMINDER_TZ || 'Europe/Istanbul';
const DAY = 86_400_000;

/** Haftalık yineleme anahtarı (epoch'tan beri hafta no): vadesi geçmiş taksit haftada bir hatırlatılır. */
export function weekBucket(today: string): number {
  return Math.floor(Date.parse(today) / (7 * DAY));
}

/** YYYY-AA-GG + n gün. */
export function addDays(day: string, n: number): string {
  return new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
}

/**
 * Müşteri bildirimi zamanlayıcıları: (1) yeniden deneme kuyruğu (dakikada bir), (2) randevu hatırlatması (saatlik, 1 gün
 * önce), (3) vadesi yaklaşan/geçen taksit hatırlatması (günlük). Her biri tekil olay anahtarıyla çalışır: sürecin
 * birden çok kopyası ya da yeniden çalışması çift gönderim yapmaz. SCHEDULER_ENABLED=false ya da replika ise çalışmaz.
 */
@Injectable()
export class CustomerNoticeScheduler {
  private readonly logger = new Logger(CustomerNoticeScheduler.name);
  private readonly enabled: boolean;

  constructor(
    private readonly notices: CustomerNoticeService,
    private readonly shops: ShopAccessService,
    @InjectDataSource() private readonly ds: DataSource,
    config: ConfigService,
  ) {
    this.enabled = config.get<boolean>('scheduler.enabled') ?? true;
  }

  private active(): boolean {
    return this.enabled && !isReplicaRole();
  }

  @Cron('* * * * *')
  async retries(): Promise<void> {
    if (!this.active()) return;
    try {
      await this.notices.processDue();
    } catch (err) {
      this.logger.warn(`Bildirim yeniden deneme turu başarısız: ${(err as Error).message}`);
    }
  }

  @Cron('5 * * * *', { timeZone: TIME_ZONE })
  async appointmentReminders(): Promise<void> {
    if (!this.active()) return;
    await this.shops.forEachShop('Randevu hatırlatması', async () => void (await this.remindAppointments()));
  }

  /**
   * Önümüzdeki 24 saat içindeki planlı randevular. Randevu 24 saatten daha yakın bir tarih için açıldıysa ayrıca
   * hatırlatılmaz (oluşturma bildirimi zaten yakındır). Silinen ya da iptal edilen işin randevusu da hatırlatılmaz.
   */
  async remindAppointments(): Promise<number> {
    const shopId = ShopContext.requireShopId();
    const rows: { id: string; starts_at: Date }[] = await this.ds.query(
      `SELECT a.id, a.starts_at FROM field_appointments a
        WHERE a.shop_id = $1 AND a.deleted_at IS NULL AND a.status = 'planned'
          AND a.starts_at > now() + interval '1 hour' AND a.starts_at <= now() + interval '24 hours'
          AND a.created_at <= a.starts_at - interval '24 hours'
          AND NOT EXISTS (SELECT 1 FROM processing_jobs j WHERE j.id = a.job_id AND j.shop_id = a.shop_id
                            AND (j.deleted_at IS NOT NULL OR j.status = 'cancelled'))`,
      [shopId],
    );
    let n = 0;
    for (const r of rows) {
      const c = await this.notices.appointmentContext(shopId, r.id);
      if (!c?.customerId) continue;
      await this.notices.notify({
        type: CustomerNoticeType.APPOINTMENT_REMINDER,
        customerId: c.customerId,
        eventKey: `appt-rem:${r.id}:${new Date(r.starts_at).toISOString()}`,
        relatedType: 'appointment',
        relatedId: r.id,
        values: c.values,
      });
      n++;
    }
    return n;
  }

  @Cron(process.env.CUSTOMER_DEBT_NOTICE_CRON || '0 10 * * *', { timeZone: TIME_ZONE })
  async debts(): Promise<void> {
    if (!this.active()) return;
    await this.shops.forEachShop('Vade hatırlatması', async () => void (await this.remindDebts(localToday(new Date()))));
  }

  /** Vadesine 3 gün kalan ve vadesi son 90 günde geçmiş, ödenmemiş taksitler. */
  async remindDebts(today: string): Promise<number> {
    const shopId = ShopContext.requireShopId();
    const soon = addDays(today, 3);
    const rows: { id: string; due_date: string; amount: string; paid_amount: string; customer_id: string }[] = await this.ds.query(
      `SELECT i.id, to_char(i.due_date, 'YYYY-MM-DD') AS due_date, i.amount, i.paid_amount, p.customer_id
         FROM installments i
         JOIN installment_plans p ON p.id = i.plan_id AND p.shop_id = i.shop_id AND p.deleted_at IS NULL AND p.status = 'active'
        WHERE i.shop_id = $1 AND i.deleted_at IS NULL AND i.paid_at IS NULL AND i.paid_amount < i.amount
          AND (i.due_date = $2::date OR (i.due_date < $3::date AND i.due_date >= $3::date - 90))`,
      [shopId, soon, today],
    );
    let n = 0;
    for (const r of rows) {
      const overdue = r.due_date < today;
      await this.notices.notify({
        type: overdue ? CustomerNoticeType.DEBT_OVERDUE : CustomerNoticeType.DEBT_DUE_SOON,
        customerId: r.customer_id,
        eventKey: overdue ? `overdue:${r.id}:${weekBucket(today)}` : `due:${r.id}`,
        relatedType: 'installment',
        relatedId: r.id,
        values: { tutar: formatMoney(Number(r.amount) - Number(r.paid_amount)), tarih: formatDateTr(r.due_date) },
      });
      n++;
    }
    return n;
  }
}
