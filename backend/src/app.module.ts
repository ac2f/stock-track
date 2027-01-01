import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import configuration from './config/configuration';
import { envValidationSchema } from './config/env.validation';
import { typeOrmAsyncConfig } from './config/typeorm.config';
import { ErrorsModule } from './common/errors/errors.module';
import { AuthModule } from './modules/auth/auth.module';
import { IdentityModule } from './modules/identity/identity.module';
import { TelegramModule } from './modules/telegram/telegram.module';
import { BankReconciliationModule } from './modules/bank-reconciliation/bank-reconciliation.module';
import { UsersModule } from './modules/users/users.module';
import { SuppliersModule } from './modules/suppliers/suppliers.module';
import { VehiclesModule } from './modules/vehicles/vehicles.module';
import { BankAccountsModule } from './modules/bank-accounts/bank-accounts.module';
import { WarehousesModule } from './modules/warehouses/warehouses.module';
import { CurrencyModule } from './modules/currency/currency.module';
import { MaterialsModule } from './modules/materials/materials.module';
import { StockModule } from './modules/stock/stock.module';
import { PurchasesModule } from './modules/purchases/purchases.module';
import { ProcessingModule } from './modules/processing/processing.module';
import { FieldModule } from './modules/field/field.module';
import { CustomersModule } from './modules/customers/customers.module';
import { CustomerAccountsModule } from './modules/customer-accounts/customer-accounts.module';
import { SalesModule } from './modules/sales/sales.module';
import { PriceStrategiesModule } from './modules/price-strategies/price-strategies.module';
import { QuotesModule } from './modules/quotes/quotes.module';
import { ReportsModule } from './modules/reports/reports.module';
import { ExpensesModule } from './modules/expenses/expenses.module';
import { ServiceCatalogModule } from './modules/service-catalog/service-catalog.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { SettingsModule } from './modules/settings/settings.module';
import { FiscalModule } from './modules/fiscal/fiscal.module';
import { EInvoiceModule } from './modules/einvoice/einvoice.module';
import { LinkPreviewModule } from './modules/link-preview/link-preview.module';
import { PortalModule } from './modules/portal/portal.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { BackupsModule } from './modules/backups/backups.module';
import { CorelModule } from './modules/corel/corel.module';
import { ShopsModule } from './modules/shops/shops.module';
import { LicensingModule } from './modules/licensing/licensing.module';
import { GeoModule } from './modules/geo/geo.module';
import { ChangeRequestsModule } from './modules/change-requests/change-requests.module';
import { PlatformModule } from './modules/platform/platform.module';
import { ShopTransfersModule } from './modules/shop-transfers/shop-transfers.module';
import { SyncModule } from './modules/sync/sync.module';
import { AuditModule } from './modules/audit/audit.module';
import { ShowcaseModule } from './modules/showcase/showcase.module';
import { LegalModule } from './modules/legal/legal.module';
import { ComplianceModule } from './modules/compliance/compliance.module';
import { IdempotencyModule } from './common/idempotency/idempotency.module';
import { CacheModule } from './common/cache/cache.module';
import { HealthController } from './health.controller';

@Module({
  imports: [
    ErrorsModule,
    // Konfigürasyon: global, .env doğrulamalı, tipli.
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validationSchema: envValidationSchema,
      validationOptions: { abortEarly: false },
    }),

    // Veritabanı bağlantısı (async fabrika ile ConfigService'ten beslenir).
    TypeOrmModule.forRootAsync(typeOrmAsyncConfig),

    // Olay yayını (bildirim) ve zamanlanmış görevler (kur/hatırlatma).
    EventEmitterModule.forRoot(),
    ScheduleModule.forRoot(),

    // Redis önbelleği + hız sınırı (Redis yoksa bellek).
    CacheModule,

    // İş modülleri (bounded contexts).
    LicensingModule,
    ShopsModule,
    AuditModule,
    LegalModule,
    ComplianceModule,
    GeoModule,
    PlatformModule,
    ShowcaseModule,
    ChangeRequestsModule,
    SyncModule,
    IdempotencyModule,
    IdentityModule,
    AuthModule,
    UsersModule,
    SuppliersModule,
    VehiclesModule,
    BankAccountsModule,
    WarehousesModule,
    CurrencyModule,
    MaterialsModule,
    StockModule,
    PurchasesModule,
    ProcessingModule,
    FieldModule,
    CustomersModule,
    CustomerAccountsModule,
    SalesModule,
    ShopTransfersModule,
    PriceStrategiesModule,
    QuotesModule,
    ReportsModule,
    ServiceCatalogModule,
    ExpensesModule,
    DocumentsModule,
    SettingsModule,
    FiscalModule,
    EInvoiceModule,
    PortalModule,
    LinkPreviewModule,
    NotificationsModule,
    BackupsModule,
    TelegramModule,
    BankReconciliationModule,
    CorelModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
