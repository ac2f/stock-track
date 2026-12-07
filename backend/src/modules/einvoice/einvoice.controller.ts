import { Controller, Get, Header, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ShopFeatureRequired, ShopScope } from '../../common/shop/shop-access.decorator';
import { PrimaryOnly } from '../sync/sync.decorators';
import { EInvoiceService } from './einvoice.service';

/** e-Fatura hazırlığı: XML taslağı üretimi (gönderim yok). Satış izniyle aynı kapı. */
@ApiTags('einvoice')
@ApiBearerAuth()
@ShopScope('sales')
@ShopFeatureRequired('advancedFinance')
@Controller({ path: 'einvoice', version: '1' })
export class EInvoiceController {
  constructor(private readonly einvoice: EInvoiceService) {}

  /** Seçili entegratör ve gönderime hazır olup olmadığı. */
  @Get('provider')
  provider() {
    return this.einvoice.providerStatus();
  }

  /** Satışın UBL-TR 2.1 XML taslağı. */
  @Get('sales/:saleId/xml')
  @Header('Content-Type', 'application/xml; charset=utf-8')
  xml(@Param('saleId', ParseUUIDPipe) saleId: string): Promise<string> {
    return this.einvoice.xmlForSale(saleId);
  }

  /** Gönderim denemesi: entegratör seçilmemişse `not_configured` döner. */
  @PrimaryOnly()
  @Post('sales/:saleId/send')
  send(@Param('saleId', ParseUUIDPipe) saleId: string) {
    return this.einvoice.sendSale(saleId);
  }
}
