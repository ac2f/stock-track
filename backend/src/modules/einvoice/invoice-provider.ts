import { EInvoice, SendResult } from './einvoice.model';

/**
 * e-Fatura entegratörü arayüzü. Özel entegratör seçimi operatör kararıdır; seçilince bu arayüzü uygulayan
 * bir sınıf yazılıp `INVOICE_PROVIDER` ile bağlanır. Bu sürümde YALNIZ üretim (XML) vardır, gönderim yoktur.
 */
export interface InvoiceProvider {
  readonly name: string;
  /** Entegratör kimlik bilgileri tanımlı ve gönderime hazır mı? */
  isConfigured(): boolean;
  /** Faturayı GİB biçiminde (UBL-TR 2.1) XML'e çevirir. */
  buildXml(invoice: EInvoice): string;
  /** Faturayı entegratöre gönderir. */
  send(invoice: EInvoice, xml: string): Promise<SendResult>;
}

export const INVOICE_PROVIDER = Symbol('INVOICE_PROVIDER');
