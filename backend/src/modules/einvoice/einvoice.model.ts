/**
 * e-Fatura için entegratörden bağımsız, yalın fatura modeli (docs/MALI.md § e-Fatura hazırlığı).
 * Tutarlar belge para biriminde, 2 ondalıktır; hepsi satışta SAKLANMIŞ değerlerdir (yeniden hesaplanmaz).
 */
export interface EInvoiceParty {
  name: string;
  /** VKN (10 hane) ya da TCKN (11 hane); yoksa boş. */
  taxNo: string;
  address: string;
  phone?: string;
  email?: string;
}

export interface EInvoiceLine {
  seq: number;
  name: string;
  quantity: number;
  /** UN/ECE birim kodu (C62 adet, MTR metre, MTK m²). */
  unitCode: string;
  unitPrice: number;
  /** Kalem matrahı (iskonto düşülmüş, KDV hariç). */
  net: number;
  vatRate: number;
  vat: number;
  withholdingTenths: number;
  withholding: number;
}

export interface EInvoiceTaxRow {
  vatRate: number;
  net: number;
  vat: number;
}

export interface EInvoice {
  /** Belge numarası (SAT-2026-000123). */
  id: string;
  /** Benzersiz kimlik (UUID): satış kimliği. */
  uuid: string;
  issueDate: string; // YYYY-AA-GG
  issueTime: string; // SS:DD:ss
  currency: string;
  /** SATIS | IADE | TEVKIFAT ... (GİB fatura tipi kodu). */
  typeCode: string;
  /** TEMELFATURA | TICARIFATURA ... */
  profile: string;
  supplier: EInvoiceParty;
  customer: EInvoiceParty;
  lines: EInvoiceLine[];
  taxRows: EInvoiceTaxRow[];
  net: number;
  vat: number;
  withholding: number;
  /** Matrah + KDV. */
  grand: number;
  /** Ödenecek: genel toplam − tevkifat. */
  payable: number;
  note?: string;
}

export interface SendResult {
  status: 'not_configured' | 'accepted' | 'rejected';
  providerRef?: string;
  message?: string;
}
