import { LEDGER_CURRENCY } from '../../../common/money/currency';
import { reportLedgerSql } from '../../../common/money/rate-sql';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ShopContext } from '../../../common/shop/shop-context';
import { SettingsService } from '../../settings/settings.service';
import { pricingProfile, PricingProfile } from '../customer-pricing.util';
import { CustomersService } from './customers.service';

/** Müşterinin fiyat profili: grup liste indirimi + son 12 ay cirosuna göre sadakat kademesi. */
@Injectable()
export class CustomerPricingService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly customers: CustomersService,
    private readonly settings: SettingsService,
  ) {}

  /**
   * Son 12 ayın cirosu: satış ve işleme borçları (indirim/düzeltme hariç). İptal edilen işin borcu defterde durur, karşısına
   * alacak yazılır; iş iş netleştirilir ki iptal ciroya girmesin. Emanet malın sahip payı (borcu olmayan alacak) sayılmaz.
   */
  async turnover12m(customerId: string): Promise<number> {
    // Dövizli hareket işlem günü kuruyla hesap birimine çevrilir (seviye eşikleri o birimdedir).
    const shopId = ShopContext.requireShopId();
    const amount = reportLedgerSql(LEDGER_CURRENCY, { currency: 'currency', amount: 'amount', at: 'occurred_at' }, shopId);
    const [row]: { v: string | null }[] = await this.dataSource.query(
      `SELECT COALESCE(SUM(GREATEST(debit - credit, 0)), 0) AS v
         FROM (
           SELECT SUM(${amount}) FILTER (WHERE entry_type = 'debit' AND occurred_at >= now() - interval '365 days') AS debit,
                  COALESCE(SUM(${amount}) FILTER (WHERE entry_type = 'credit'), 0) AS credit
             FROM customer_ledger_entries
            WHERE shop_id = $1 AND customer_id = $2 AND deleted_at IS NULL AND source_type IN ('sale', 'processing', 'quote')
            GROUP BY source_type, COALESCE(source_id::text, id::text)
         ) s
        WHERE debit > 0`,
      [shopId, customerId],
    );
    return Number(row?.v ?? 0);
  }

  async profile(customerId: string): Promise<PricingProfile> {
    const c = await this.customers.findOne(customerId);
    const [settings, turnover] = await Promise.all([this.settings.getCustomerPricing(), this.turnover12m(customerId)]);
    return pricingProfile({ segment: c.segment, customPercent: c.discountPercent, settings, turnover12m: turnover });
  }
}
