import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Customer } from '../../customers/entities/customer.entity';
import { LEDGER_CURRENCY, balanceValueSql, balancesOf, balancesText } from '../../../common/money/currency';
import { CurrencyService } from '../../currency/currency.service';
import { formatMoney } from '../customer/customer-notice.util';
import { NotificationType } from '../enums/notification.enums';
import { NotificationsService } from '../notifications.service';
import { ShopAccessService } from '../../shops/shop-access.service';
import { SettingsService } from '../../settings/settings.service';

/**
 * Borç hatırlatma. Eşik üstü bakiyesi olan müşterilere periyodik hatırlatma
 * gönderir (her dükkân kendi müşterilerine). SCHEDULER_ENABLED=false ise çalışmaz (cluster'da tek replikada açık).
 */
@Injectable()
export class DebtReminderScheduler {
  private readonly logger = new Logger(DebtReminderScheduler.name);
  private readonly enabled: boolean;
  private readonly threshold: number;

  constructor(
    private readonly notifications: NotificationsService,
    private readonly shops: ShopAccessService,
    private readonly settings: SettingsService,
    private readonly currency: CurrencyService,
    @InjectRepository(Customer)
    private readonly customersRepo: Repository<Customer>,
    configService: ConfigService,
  ) {
    this.enabled = configService.get<boolean>('scheduler.enabled') ?? true;
    this.threshold =
      configService.get<number>('notifications.debtReminderThreshold') ?? 0;
  }

  @Cron(process.env.DEBT_REMINDER_CRON || '0 9 * * *', { timeZone: process.env.SUBSCRIPTION_REMINDER_TZ || 'Europe/Istanbul' })
  async handle(): Promise<void> {
    if (!this.enabled) {
      return;
    }
    await this.shops.forEachShop('Borç hatırlatma', () => this.remindShop());
  }

  /** O anki dükkânın borçlularına hatırlatma. */
  private async remindShop(): Promise<void> {
    // portalToken varsayılan seçimde yok (select: false): bağlantı için açıkça seçilir.
    const debtors = await this.customersRepo
      .createQueryBuilder('c')
      .addSelect('c.portalToken')
      .where(`${balanceValueSql('c', await this.currency.rates())} > :threshold`, { threshold: this.threshold })
      .andWhere('c.is_active AND c.anonymized_at IS NULL')
      .getMany();
    this.logger.log(`Borç hatırlatma: ${debtors.length} müşteri.`);
    // Portal temel adresi sistem sahibinin ayarıdır (işletme değiştiremez).
    const portalBaseUrl = (await this.settings.getBusiness()).portalBaseUrl.replace(/\/+$/, '');

    for (const customer of debtors) {
      const portalLink =
        portalBaseUrl && customer.portalToken
          ? ` Detay: ${portalBaseUrl}/${customer.portalToken}`
          : '';
      await this.notifications.notify({
        type: NotificationType.DEBT_REMINDER,
        subject: 'Borç hatırlatması',
        body:
          `Sayın ${customer.name}, güncel bakiyeniz ${balancesText(balancesOf(customer), LEDGER_CURRENCY, formatMoney)}. ` +
          `Ödemeniz için teşekkür ederiz.${portalLink}`,
        telegramChatId: customer.telegramChatId,
        relatedType: 'customer',
        relatedId: customer.id,
      });
    }
  }
}
