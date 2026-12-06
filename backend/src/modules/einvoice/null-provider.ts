import { EInvoice, SendResult } from './einvoice.model';
import { InvoiceProvider } from './invoice-provider';
import { buildUblTrInvoice } from './ubl-tr.builder';

/** Entegratör seçilmemişken kullanılan sağlayıcı: XML üretir, göndermez. */
export class NullProvider implements InvoiceProvider {
  readonly name = 'null';

  isConfigured(): boolean {
    return false;
  }

  buildXml(invoice: EInvoice): string {
    return buildUblTrInvoice(invoice);
  }

  send(_invoice: EInvoice, _xml: string): Promise<SendResult> {
    return Promise.resolve({
      status: 'not_configured',
      message: 'e-Fatura entegratörü seçilmedi; fatura yalnızca XML olarak üretildi, gönderilmedi.',
    });
  }
}
