import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PaymentDirection } from '../../../common/enums/payment-direction.enum';
import { ShopContext } from '../../../common/shop/shop-context';
import { isReplicaRole } from '../../sync/sync-role';
import { CustomerNoticeType } from './customer-notice.types';
import { formatDateTr, formatMoney, isDeliveredStage } from './customer-notice.util';
import { CustomerNoticeService } from './customer-notice.service';

/**
 * İş olaylarını müşteri bildirimine çevirir. Olaylar istek bağlamında (dükkân bilinir) ve işlem commit'inden SONRA
 * yayınlanır; dinleyici asla fırlatmaz (iş akışı bildirim hatasıyla bozulmaz) ve yerel sunucuda (replika) susar.
 */
@Injectable()
export class CustomerNoticeListeners {
  private readonly logger = new Logger(CustomerNoticeListeners.name);

  constructor(private readonly notices: CustomerNoticeService) {}

  private async run(label: string, fn: (shopId: string) => Promise<void>): Promise<void> {
    if (isReplicaRole()) return;
    const shopId = ShopContext.shopId();
    if (!shopId) return;
    try {
      await fn(shopId);
    } catch (err) {
      this.logger.warn(`Müşteri bildirimi (${label}) atlandı: ${(err as Error).message}`);
    }
  }

  @OnEvent('quote.status-changed')
  onQuote(e: { quoteId: string; status: string }): Promise<void> {
    return this.run('teklif', async (shopId) => {
      if (e.status !== 'sent' && e.status !== 'accepted') return;
      const c = await this.notices.quoteContext(shopId, e.quoteId);
      if (!c?.customerId) return;
      await this.notices.notify({
        type: e.status === 'sent' ? CustomerNoticeType.QUOTE_SENT : CustomerNoticeType.QUOTE_ACCEPTED,
        customerId: c.customerId,
        // Durum geri alınıp yeniden verilirse yeni bildirim istenir: zaman damgası değil sayaç yok; aynı durum bir kez.
        eventKey: `quote:${e.quoteId}:${e.status}`,
        relatedType: 'quote',
        relatedId: e.quoteId,
        values: c.values,
      });
    });
  }

  @OnEvent('job.queued')
  onJobQueued(e: { jobId: string }): Promise<void> {
    return this.run('iş kuyruğa', async (shopId) => {
      const c = await this.notices.jobContext(shopId, e.jobId);
      if (!c?.customerId) return;
      await this.notices.notify({
        type: CustomerNoticeType.JOB_QUEUED,
        customerId: c.customerId,
        eventKey: `queued:${e.jobId}`,
        relatedType: 'job',
        relatedId: e.jobId,
        values: { is_no: c.values.is_no, durum: 'Kuyrukta' },
      });
    });
  }

  @OnEvent('job.status-changed')
  onJobStatus(e: { jobId: string; status: string }): Promise<void> {
    return this.run('iş durumu', async (shopId) => {
      const type = e.status === 'in_progress' ? CustomerNoticeType.JOB_STARTED : e.status === 'completed' ? CustomerNoticeType.JOB_READY : null;
      if (!type) return;
      const c = await this.notices.jobContext(shopId, e.jobId);
      if (!c?.customerId) return;
      await this.notices.notify({
        type,
        customerId: c.customerId,
        eventKey: `${e.status}:${e.jobId}`,
        relatedType: 'job',
        relatedId: e.jobId,
        values: { is_no: c.values.is_no, durum: type === CustomerNoticeType.JOB_STARTED ? 'Üretimde' : 'Hazır' },
      });
    });
  }

  @OnEvent('job.stage-changed')
  onJobStage(e: { jobId: string; stageName: string; historyId: string }): Promise<void> {
    return this.run('iş aşaması', async (shopId) => {
      const c = await this.notices.jobContext(shopId, e.jobId);
      if (!c?.customerId) return;
      const delivered = isDeliveredStage(e.stageName);
      await this.notices.notify({
        type: delivered ? CustomerNoticeType.JOB_DELIVERED : CustomerNoticeType.JOB_STAGE,
        customerId: c.customerId,
        // Teslim iki yoldan (aşama / teslim randevusu) gelebilir: tek anahtar → bir kez.
        eventKey: delivered ? `delivered:${e.jobId}` : `stage:${e.jobId}:${e.historyId}`,
        relatedType: 'job',
        relatedId: e.jobId,
        values: { is_no: c.values.is_no, durum: e.stageName },
      });
    });
  }

  @OnEvent('appointment.created')
  onApptCreated(e: { id: string }): Promise<void> {
    return this.appt(e.id, CustomerNoticeType.APPOINTMENT_CREATED, `appt-created:${e.id}`);
  }

  @OnEvent('appointment.changed')
  onApptChanged(e: { id: string; rev: string }): Promise<void> {
    return this.appt(e.id, CustomerNoticeType.APPOINTMENT_CHANGED, `appt-changed:${e.id}:${e.rev}`);
  }

  @OnEvent('appointment.cancelled')
  onApptCancelled(e: { id: string }): Promise<void> {
    return this.appt(e.id, CustomerNoticeType.APPOINTMENT_CANCELLED, `appt-cancel:${e.id}`);
  }

  @OnEvent('appointment.done')
  onApptDone(e: { id: string }): Promise<void> {
    return this.run('randevu tamamlandı', async (shopId) => {
      const c = await this.notices.appointmentContext(shopId, e.id);
      // Teslim randevusu tamamlandı = iş teslim edildi.
      if (!c?.customerId || c.kind !== 'delivery' || !c.jobId) return;
      await this.notices.notify({
        type: CustomerNoticeType.JOB_DELIVERED,
        customerId: c.customerId,
        eventKey: `delivered:${c.jobId}`,
        relatedType: 'job',
        relatedId: c.jobId,
        values: { is_no: c.values.is_no, durum: 'Teslim edildi', tarih: formatDateTr(new Date()) },
      });
    });
  }

  private appt(id: string, type: CustomerNoticeType, eventKey: string): Promise<void> {
    return this.run('randevu', async (shopId) => {
      const c = await this.notices.appointmentContext(shopId, id);
      if (!c?.customerId) return;
      await this.notices.notify({ type, customerId: c.customerId, eventKey, relatedType: 'appointment', relatedId: id, values: c.values });
    });
  }

  @OnEvent('payment.received')
  onPayment(e: { customerId: string; paymentId: string; amount: number; currency?: string; direction: PaymentDirection }): Promise<void> {
    return this.run('ödeme', async () => {
      // Yalnız müşteriden gelen tahsilat; müşteriye yapılan ödeme (iade/avans) bildirilmez.
      if (e.direction !== PaymentDirection.INCOMING) return;
      await this.notices.notify({
        type: CustomerNoticeType.PAYMENT_RECEIVED,
        customerId: e.customerId,
        eventKey: `payment:${e.paymentId}`,
        relatedType: 'payment',
        relatedId: e.paymentId,
        values: { tutar: formatMoney(e.amount, e.currency), tarih: formatDateTr(new Date()) },
      });
    });
  }
}
