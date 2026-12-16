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

  /** Son 12 ayın cirosu: satış ve işleme borçları (indirim/düzeltme hariç). */
  async turnover12m(customerId: string): Promise<number> {
    const [row]: { v: string | null }[] = await this.dataSource.query(
      `SELECT COALESCE(SUM(amount), 0) AS v
         FROM customer_ledger_entries
        WHERE shop_id = $1 AND customer_id = $2 AND deleted_at IS NULL
          AND entry_type = 'debit' AND source_type IN ('sale', 'processing')
          AND occurred_at >= now() - interval '365 days'`,
      [ShopContext.requireShopId(), customerId],
    );
    return Number(row?.v ?? 0);
  }

  async profile(customerId: string): Promise<PricingProfile> {
    const c = await this.customers.findOne(customerId);
    const [settings, turnover] = await Promise.all([this.settings.getCustomerPricing(), this.turnover12m(customerId)]);
    return pricingProfile({ segment: c.segment, customPercent: c.discountPercent, settings, turnover12m: turnover });
  }
}
