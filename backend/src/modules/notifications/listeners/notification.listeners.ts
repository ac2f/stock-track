import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PaymentDirection } from '../../../common/enums/payment-direction.enum';
import { Customer } from '../../customers/entities/customer.entity';
import { NotificationType } from '../enums/notification.enums';
import { NotificationsService } from '../notifications.service';
import { AlertInput, AlertsService } from '../alerts.service';
import { NotificationTopic } from '../enums/notification-topic';
import { Balances, LEDGER_CURRENCY, balancesText } from '../../../common/money/currency';
import { formatMoney } from '../customer/customer-notice.util';
import { saleQuantityUnit } from '../../quotes/quote-measure';
import { ShopContext } from '../../../common/shop/shop-context';

export interface PaymentReceivedEvent {
  customerId: string;
  paymentId: string;
  amount: number;
  baseAmount: number;
  direction: PaymentDirection;
  balanceAfter: number;
  /** Alınan paranın birimi; yoksa hesap birimi. */
  currency?: string;
  /** Dövizli hesapta bütün birimlerdeki bakiye. */
  balances?: Balances;
}

export interface SaleCreatedEvent {
  saleId: string;
  buyerCustomerId: string;
  ownerCustomerId?: string;
  baseSaleTotal: number;
  baseOwnerAmount: number;
  businessMargin: number;
}

export interface StockLowEvent {
  plateId: string;
  plateName: string;
  warehouseId?: string;
  quantity: number;
  reorderLevel: number;
  measurementType?: string;
}

@Injectable()
export class NotificationListeners {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly alerts: AlertsService,
    @InjectRepository(Customer)
    private readonly customersRepo: Repository<Customer>,
  ) {}

  @OnEvent('payment.received')
  async onPaymentReceived(e: PaymentReceivedEvent): Promise<void> {
    const customer = await this.customersRepo.findOne({
      where: { id: e.customerId },
    });
    const kind =
      e.direction === PaymentDirection.INCOMING
        ? 'Ödemeniz alındı'
        : 'Tarafınıza ödeme yapıldı';
    await this.notifications.notify({
      type: NotificationType.PAYMENT_RECEIVED,
      subject: kind,
      body:
        `${customer?.name ?? 'Müşteri'} — tutar: ${formatMoney(e.amount, e.currency)}. ` +
        `Kalan bakiye: ${e.balances ? balancesText(e.balances, LEDGER_CURRENCY, formatMoney) : formatMoney(e.balanceAfter)}.`,
      telegramChatId: customer?.telegramChatId,
      // WhatsApp/e-posta ile müşteriye bildirim artık müşteri bildirimleri matrisinden (customer/) gider: şube ayarı,
      // vazgeçme ve günlük sınır orada uygulanır. Bu iç kanal yalnız Telegram ve defterdir.
      relatedType: 'payment',
      relatedId: e.paymentId,
    });
  }

  @OnEvent('sale.created')
  async onSaleCreated(e: SaleCreatedEvent): Promise<void> {
    // Üçüncü kişi sahibine payını bildir.
    if (e.ownerCustomerId && e.baseOwnerAmount > 0) {
      const owner = await this.customersRepo.findOne({
        where: { id: e.ownerCustomerId },
      });
      await this.notifications.notify({
        type: NotificationType.SALE_CREATED,
        subject: 'Malzemeniz satıldı',
        body: `Satıştan payınız: ${formatMoney(e.baseOwnerAmount)}.`,
        telegramChatId: owner?.telegramChatId,
        relatedType: 'sale',
        relatedId: e.saleId,
      });
    } else {
      // Sahibi yoksa yalnızca işletme kaydı/log.
      await this.notifications.notify({
        type: NotificationType.SALE_CREATED,
        subject: 'Satış kaydedildi',
        body: `Satış tutarı: ${formatMoney(e.baseSaleTotal)}, kâr: ${formatMoney(e.businessMargin)}.`,
        relatedType: 'sale',
        relatedId: e.saleId,
      });
    }
  }

  /** Yeni işletme kaydı: sistem sahibine (ilk dükkânın bildirim sohbetine) haber verir. */
  @OnEvent('business.registered')
  async onBusinessRegistered(e: {
    shopName: string;
    ownerName: string;
    phone: string;
    province: string;
    district: string;
    status: 'pending' | 'active';
  }): Promise<void> {
    await this.notifications.notify({
      type: NotificationType.GENERIC,
      subject: e.status === 'pending' ? 'Yeni işletme kaydı — onay bekliyor' : 'Yeni işletme kaydı',
      body: `${e.shopName} (${e.province}/${e.district}) — ${e.ownerName}, ${e.phone}.`,
      relatedType: 'shop',
    });
  }

  /** Yeni/güncellenen değişiklik talebi: sistem sahibine (ilk dükkânın bildirim sohbetine) haber verir. */
  @OnEvent('change-request.submitted')
  async onChangeRequestSubmitted(e: {
    requestId: string;
    shopName: string;
    typeLabel: string;
    title: string;
    updated: boolean;
  }): Promise<void> {
    // Talep isteyen işletmenin bağlamında açılır; bildirim sistem sahibine gider (dükkânsız bağlam).
    await ShopContext.unscoped(() =>
      this.notifications.notify({
        type: NotificationType.GENERIC,
        subject: e.updated ? 'Onay bekleyen talep güncellendi' : 'Yeni onay talebi',
        body: `${e.shopName}: ${e.typeLabel} — ${e.title}. Platform > Onay bekleyenler'den inceleyin.`,
        relatedType: 'change-request',
        relatedId: e.requestId,
      }),
    );
  }

  /** Talebin kararı (onay/ret/geri çekme): isteyen işletmenin bildirim sohbetine gider. */
  @OnEvent('change-request.decided')
  async onChangeRequestDecided(e: {
    requestId: string;
    shopId: string;
    status: string;
    typeLabel: string;
    title: string;
    note: string | null;
  }): Promise<void> {
    if (e.status === 'cancelled') return; // geri çekmeyi isteyen kendisi yaptı
    const approved = e.status === 'approved';
    await ShopContext.forShop(e.shopId, () =>
      this.notifications.notify({
        type: NotificationType.GENERIC,
        subject: approved ? 'Değişiklik talebi onaylandı' : 'Değişiklik talebi reddedildi',
        body: `${e.typeLabel}: ${e.title}.${e.note ? ` Not: ${e.note}` : ''}`,
        topic: NotificationTopic.SALES,
        relatedType: 'change-request',
        relatedId: e.requestId,
      }),
    );
  }

  /**
   * İşletmeler arası teklif/onay/ret/geri alma: bildirim, olayı BAŞLATAN değil, haberdar edilecek
   * işletmenin bağlamında ve o işletmenin Telegram grubuna (satış konusu) gider. İçerikte yalnız
   * karşı işletmenin adı ve belge numarası vardır.
   */
  @OnEvent('shop-transfer.activity')
  async onShopTransferActivity(e: { shopId: string; subject: string; body: string; transferId: string }): Promise<void> {
    await ShopContext.forShop(e.shopId, () =>
      this.notifications.notify({
        type: NotificationType.GENERIC,
        subject: e.subject,
        body: e.body,
        topic: NotificationTopic.SALES,
        relatedType: 'shop-transfer',
        relatedId: e.transferId,
      }),
    );
  }

  /** Müşteri hesabından gelen talep/yanıt: işletmenin bağlamında, satış konusuna. */
  @OnEvent('customer-portal.activity')
  async onCustomerPortalActivity(e: { shopId: string } & Partial<Pick<AlertInput, 'event'>> & Omit<AlertInput, 'event'>): Promise<void> {
    const { shopId, ...alert } = e;
    await ShopContext.forShop(shopId, () =>
      this.alerts.raise({ link: '/customer-requests', ...alert, event: alert.event ?? 'customer_request' }),
    );
  }

  @OnEvent('stock.low')
  async onStockLow(e: StockLowEvent): Promise<void> {
    // Hedef owner chat (varsayılan); recipient verilmezse TelegramChannel default'u kullanır.
    const amount = (n: number) => `${n.toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ${saleQuantityUnit(e.measurementType)}`;
    await this.notifications.notify({
      type: NotificationType.STOCK_LOW,
      subject: 'Kritik stok uyarısı',
      body: `${e.plateName} stoğu kritik seviyede: ${amount(e.quantity)} (eşik: ${amount(e.reorderLevel)}).`,
      relatedType: 'plate',
      relatedId: e.plateId,
    });
  }
}
