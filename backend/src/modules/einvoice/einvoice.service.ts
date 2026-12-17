import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { MeasurementType } from '../../common/enums/measurement-type.enum';
import { vatBreakdownOf } from '../../common/money/vat-doc';
import { mulDivRound, toKurus } from '../../common/money/vat-calc';
import { SalesService } from '../sales/sales.service';
import { SettingsService } from '../settings/settings.service';
import { EInvoice, EInvoiceLine, SendResult } from './einvoice.model';
import { INVOICE_PROVIDER, InvoiceProvider } from './invoice-provider';

const UNIT_CODES: Record<MeasurementType, string> = {
  [MeasurementType.AREA]: 'MTK',
  [MeasurementType.LENGTH]: 'MTR',
  [MeasurementType.PIECE]: 'C62',
  [MeasurementType.WEIGHT]: 'KGM',
  [MeasurementType.TIME]: 'HUR',
};

const round4 = (n: number): number => Math.round(n * 10000) / 10000;

/** Satıştan e-Fatura taslağı (UBL-TR 2.1 XML) üretir; gönderim yoktur (NullProvider). */
@Injectable()
export class EInvoiceService {
  constructor(
    private readonly sales: SalesService,
    private readonly settings: SettingsService,
    @Inject(INVOICE_PROVIDER) private readonly provider: InvoiceProvider,
  ) {}

  providerStatus(): { name: string; configured: boolean } {
    return {
      name: this.provider.name,
      configured: this.provider.isConfigured(),
    };
  }

  /** Satışın saklanmış KDV değerlerinden fatura modeli. KDV'siz (vatMode 'none') satış faturalanamaz. */
  async modelForSale(saleId: string): Promise<EInvoice> {
    const sale = await this.sales.findOne(saleId);
    if (!sale.vatMode || sale.vatMode === 'none') {
      throw new BadRequestException("Bu satış KDV'siz kaydedilmiş; e-Fatura için KDV açık olmalıdır.");
    }
    const business = await this.settings.getBusiness();
    const buyer = sale.buyerCustomer;
    const at = new Date(sale.saleDate);
    const items = sale.items ?? [];
    const lines: EInvoiceLine[] = items.map((it, i) => {
      const unitPrice = Number(it.unitPrice);
      const lineTotal = Number(it.lineTotal);
      // Ölçü biriminde (m², metre...) satılan kalemde miktar = tutar / birim fiyat (fiyat biçimine bağlı kalmaz).
      const qty = unitPrice > 0 ? round4(lineTotal / unitPrice) : Number(it.quantity);
      const net = Number(it.netAmount ?? 0);
      const vat = Number(it.vatAmount ?? 0);
      const tenths = Number(it.withholdingTenths ?? 0);
      const unit = it.plate?.measurementType ?? it.billingUnit ?? MeasurementType.PIECE;
      return {
        seq: i + 1,
        name: it.plate?.name ?? it.itemName ?? 'Malzeme',
        quantity: qty,
        unitCode: UNIT_CODES[unit] ?? 'C62',
        unitPrice: qty > 0 ? net / qty : net,
        net,
        vatRate: Number(it.vatRate ?? 0),
        vat,
        withholdingTenths: tenths,
        withholding: tenths > 0 ? mulDivRound(toKurus(vat), tenths, 10) / 100 : 0,
      };
    });
    const iso = at.toISOString();
    const withholding = Number(sale.withholdingTotal);
    return {
      id: sale.docNo ?? `SATIS-${sale.id.slice(0, 8)}`,
      uuid: sale.id,
      issueDate: iso.slice(0, 10),
      issueTime: iso.slice(11, 19),
      currency: sale.currency,
      typeCode: withholding > 0 ? 'TEVKIFAT' : 'SATIS',
      profile: 'TEMELFATURA',
      supplier: {
        name: business.name,
        taxNo: business.taxNo,
        address: business.address,
        phone: business.phone,
      },
      customer: {
        name: buyer.companyName || buyer.name,
        taxNo: buyer.taxNumber ?? '',
        address: buyer.address ?? '',
        phone: buyer.phone,
        email: buyer.email,
      },
      lines,
      taxRows: vatBreakdownOf(items).map((b) => ({
        vatRate: b.vatRate,
        net: b.net,
        vat: b.vat,
      })),
      net: Number(sale.netTotal),
      vat: Number(sale.vatTotal),
      withholding,
      grand: Number(sale.saleTotal),
      payable: Number(sale.saleTotal) - withholding,
      note: sale.note ?? undefined,
    };
  }

  /**
   * İndirilen taslak XML: bildirim başlığının hemen altına "taslak, geçerli fatura değildir" yorumu eklenir
   * (gönderim yolu bu yorumu taşımaz).
   */
  async xmlForSale(saleId: string): Promise<string> {
    return withDraftNotice(this.provider.buildXml(await this.modelForSale(saleId)));
  }

  /** Gönderim: seçili entegratör yoksa 'not_configured' döner (hiçbir şey gönderilmez). */
  async sendSale(saleId: string): Promise<SendResult> {
    const model = await this.modelForSale(saleId);
    return this.provider.send(model, this.provider.buildXml(model));
  }
}

/** e-Fatura taslağı uyarısı (XML yorumu olarak; şema doğrulamasını etkilemez). */
export const EINVOICE_DRAFT_NOTICE =
  'TASLAK: Bu dosya StockTrack tarafından bilgi amaçlı üretilmiştir. Gelir İdaresi Başkanlığına veya bir entegratöre ' +
  'iletilmemiştir ve geçerli bir fatura değildir. Resmî faturayı yetkili e-Fatura sisteminizden düzenleyin.';

/** XML bildiriminden sonra taslak uyarısını yorum olarak ekler. */
export function withDraftNotice(xml: string): string {
  const decl = /^<\?xml[^>]*\?>\n?/.exec(xml);
  const comment = `<!-- ${EINVOICE_DRAFT_NOTICE} -->\n`;
  return decl ? decl[0].replace(/\n?$/, '\n') + comment + xml.slice(decl[0].length) : comment + xml;
}
