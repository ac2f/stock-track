import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MaterialsModule } from '../materials/materials.module';
import { CustomersModule } from '../customers/customers.module';
import { CurrencyModule } from '../currency/currency.module';
import { SalesModule } from '../sales/sales.module';
import { ProcessingModule } from '../processing/processing.module';
import { SettingsModule } from '../settings/settings.module';
import { ServiceCatalogModule } from '../service-catalog/service-catalog.module';
import { FiscalModule } from '../fiscal/fiscal.module';
import { PriceStrategiesModule } from '../price-strategies/price-strategies.module';
import { Quote } from './entities/quote.entity';
import { QuoteItem } from './entities/quote-item.entity';
import { QuotesController } from './quotes.controller';
import { QuotesService } from './services/quotes.service';
import { QuoteRepriceService } from './services/quote-reprice.service';
import { QuoteShareService } from './services/quote-share.service';
import { QuoteVersion } from './entities/quote-version.entity';
import { QuoteTemplate } from './entities/quote-template.entity';
import { PublicQuoteController } from './public-quote.controller';

/**
 * Teklif (proforma) modülü. Onaylanan teklif, mevcut SalesService ve
 * ProcessingService üzerinden gerçeğe dönüştürülür (sıfır kopya muhasebe/stok).
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Quote, QuoteItem, QuoteTemplate, QuoteVersion]),
    MaterialsModule, // plaka çözümü (PlatesService)
    CustomersModule, // müşteri doğrulaması (CustomersService)
    CurrencyModule, // baz para çevrimi
    SalesModule, // satış dönüşümü (SalesService)
    ProcessingModule, // işleme dönüşümü (ProcessingService)
    SettingsModule, // süreyle kalemde asgari süre
    ServiceCatalogModule, // hizmet kalemleri ve kombinasyon indirimi
    PriceStrategiesModule, // işleme kaleminde fiyat stratejisi
    FiscalModule, // KDV hesabı, belge numarası, vade
  ],
  controllers: [QuotesController, PublicQuoteController],
  providers: [QuotesService, QuoteRepriceService, QuoteShareService],
  exports: [QuotesService, QuoteShareService],
})
export class QuotesModule {}
