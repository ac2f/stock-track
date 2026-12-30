import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Customer } from '../customers/entities/customer.entity';
import { MaterialPlate } from '../materials/entities/material-plate.entity';
import { StockLevel } from '../materials/entities/stock-level.entity';
import { ProcessingJob } from '../processing/entities/processing-job.entity';
import { Quote } from '../quotes/entities/quote.entity';
import { SuppliersModule } from '../suppliers/suppliers.module';
import { SettingsModule } from '../settings/settings.module';
import { IdentityModule } from '../identity/identity.module';
import { Notification } from './entities/notification.entity';
import { SubscriptionReminder } from './entities/subscription-reminder.entity';
import { SubscriptionReminderScheduler } from './schedulers/subscription-reminder.scheduler';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { AlertsController } from './alerts.controller';
import { AlertsService } from './alerts.service';
import { NotificationRead } from './push/notification-read.entity';
import { PushSubscriptionRow } from './push/push-subscription.entity';
import { PushService } from './push/push.service';
import { LogChannel } from './channels/log.channel';
import { TelegramChannel } from './channels/telegram.channel';
import { WhatsappChannel } from './channels/whatsapp.channel';
import { NotificationListeners } from './listeners/notification.listeners';
import { DebtReminderScheduler } from './schedulers/debt-reminder.scheduler';
import { MachineLoadService } from '../processing/services/machine-load.service';
import { MorningSummaryService } from './morning-summary.service';
import { CustomerNoticeLog } from './customer/customer-notice-log.entity';
import { CustomerNoticeSetting } from './customer/customer-notice-setting.entity';
import { ShopWhatsappConfig } from './customer/shop-whatsapp-config.entity';
import { CustomerNoticeController, CustomerNoticePublicController, NotificationChannelsController } from './customer/customer-notice.controller';
import { CustomerNoticeListeners } from './customer/customer-notice.listeners';
import { CustomerNoticeScheduler } from './customer/customer-notice.scheduler';
import { CustomerNoticeService } from './customer/customer-notice.service';

/**
 * Bildirim & hatırlatma. Olay (event-emitter) dinleyicileri ve zamanlanmış
 * görevlerle çalışır; kanallar Log (daima) ve Telegram (config-gated).
 * Customer salt-okunur olarak alıcı (telegramChatId) çözümü için kaydedilir.
 */
@Module({
  // SettingsModule: Telegram jetonu/sohbeti gönderim anında ayarlardan okunur.
  // Sabah özeti işleri, plakaları, stoğu ve teklifleri salt-okunur okur.
  imports: [
    TypeOrmModule.forFeature([
      Notification,
      SubscriptionReminder,
      Customer,
      ProcessingJob,
      MaterialPlate,
      StockLevel,
      Quote,
      CustomerNoticeSetting,
      CustomerNoticeLog,
      ShopWhatsappConfig,
      PushSubscriptionRow,
      NotificationRead,
    ]),
    SettingsModule,
    // Sabah özeti: vadesi gelen tedarikçi ödemeleri.
    SuppliersModule,
    // E-posta (abonelik hatırlatması).
    IdentityModule,
  ],
  controllers: [NotificationsController, AlertsController, CustomerNoticeController, CustomerNoticePublicController, NotificationChannelsController],
  providers: [
    NotificationsService,
    AlertsService,
    PushService,
    LogChannel,
    TelegramChannel,
    WhatsappChannel,
    NotificationListeners,
    DebtReminderScheduler,
    SubscriptionReminderScheduler,
    MorningSummaryService,
    MachineLoadService,
    CustomerNoticeService,
    CustomerNoticeListeners,
    CustomerNoticeScheduler,
  ],
  exports: [NotificationsService, CustomerNoticeService],
})
export class NotificationsModule {}
