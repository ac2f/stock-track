import { LegalModule } from '../legal/legal.module';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FieldModule } from '../field/field.module';
import { CurrencyModule } from '../currency/currency.module';
import { ServiceCatalogModule } from '../service-catalog/service-catalog.module';
import { CustomersModule } from '../customers/customers.module';
import { GeoModule } from '../geo/geo.module';
import { PlatformModule } from '../platform/platform.module';
import { QuotesModule } from '../quotes/quotes.module';
import { SettingsModule } from '../settings/settings.module';
import { StockModule } from '../stock/stock.module';
import { UsersModule } from '../users/users.module';
import { CustomerAccountsAdminController } from './controllers/customer-accounts-admin.controller';
import { CustomerPanelController } from './controllers/customer-panel.controller';
import { CustomerRegistrationController } from './controllers/customer-registration.controller';
import { ShopCustomerRequestsController } from './controllers/shop-customer-requests.controller';
import { CustomerAccountsService } from './services/customer-accounts.service';
import { CustomerPanelService } from './services/customer-panel.service';
import { ShopCustomerRequestsService } from './services/shop-customer-requests.service';

/** Sektör dışı müşteri hesapları (docs/MUSTERI-HESABI.md). Varlıklar TypeORM'a autoLoadEntities/glob ile girer. */
@Module({
  imports: [AuthModule, CurrencyModule, CustomersModule, FieldModule, GeoModule, LegalModule, PlatformModule, QuotesModule, ServiceCatalogModule, SettingsModule, StockModule, UsersModule],
  controllers: [
    CustomerRegistrationController,
    CustomerPanelController,
    ShopCustomerRequestsController,
    CustomerAccountsAdminController,
  ],
  providers: [CustomerAccountsService, CustomerPanelService, ShopCustomerRequestsService],
  exports: [CustomerAccountsService],
})
export class CustomerAccountsModule {}
