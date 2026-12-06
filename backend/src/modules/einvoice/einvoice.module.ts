import { Module } from '@nestjs/common';
import { SalesModule } from '../sales/sales.module';
import { SettingsModule } from '../settings/settings.module';
import { EInvoiceController } from './einvoice.controller';
import { EInvoiceService } from './einvoice.service';
import { INVOICE_PROVIDER } from './invoice-provider';
import { NullProvider } from './null-provider';

/**
 * e-Fatura hazırlığı. Özel entegratör seçildiğinde yalnız INVOICE_PROVIDER'ın bağlandığı sınıf değişir.
 */
@Module({
  imports: [SalesModule, SettingsModule],
  controllers: [EInvoiceController],
  providers: [EInvoiceService, { provide: INVOICE_PROVIDER, useClass: NullProvider }],
})
export class EInvoiceModule {}
