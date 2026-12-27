import { EInvoice, EInvoiceParty } from './einvoice.model';

/** XML metin/öznitelik kaçışı. */
export function xmlEscape(v: string): string {
  return v
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const n2 = (n: number): string => n.toFixed(2);

/** Birim fiyat: en az iki, en çok sekiz hane; iki haneye yuvarlanırsa miktar × fiyat satır tutarını vermez. */
const price = (n: number): string => n.toFixed(8).replace(/0{1,6}$/, '');

/** Tevkifat vergi türü kodu: işlem türüne göre GİB'in 6xx kodlarından biridir; iskelette genel kod kullanılır. */
export const DEFAULT_WITHHOLDING_CODE = '601';

function party(tag: 'AccountingSupplierParty' | 'AccountingCustomerParty', p: EInvoiceParty): string {
  // VKN 10 hane, TCKN 11 hane; şemaID buna göre.
  const scheme = p.taxNo.length === 11 ? 'TCKN' : 'VKN';
  return [
    `  <cac:${tag}>`,
    '    <cac:Party>',
    p.taxNo
      ? `      <cac:PartyIdentification><cbc:ID schemeID="${scheme}">${xmlEscape(p.taxNo)}</cbc:ID></cac:PartyIdentification>`
      : '',
    `      <cac:PartyName><cbc:Name>${xmlEscape(p.name)}</cbc:Name></cac:PartyName>`,
    `      <cac:PostalAddress><cbc:StreetName>${xmlEscape(p.address)}</cbc:StreetName><cac:Country><cbc:Name>Türkiye</cbc:Name></cac:Country></cac:PostalAddress>`,
    p.phone || p.email
      ? `      <cac:Contact>${p.phone ? `<cbc:Telephone>${xmlEscape(p.phone)}</cbc:Telephone>` : ''}${p.email ? `<cbc:ElectronicMail>${xmlEscape(p.email)}</cbc:ElectronicMail>` : ''}</cac:Contact>`
      : '',
    '    </cac:Party>',
    `  </cac:${tag}>`,
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * UBL-TR 2.1 fatura İSKELETİ üretir (docs/MALI.md § e-Fatura hazırlığı). Saf fonksiyondur: aynı girdi aynı
 * çıktıyı verir. Gönderim, imza (XAdES), zarf ve GİB şema doğrulaması entegratörün işidir; bu çıktı entegratörün
 * kabul ettiği alanları taşıyan, elle doğrulanmaya hazır bir taslaktır.
 */
export function buildUblTrInvoice(inv: EInvoice): string {
  const cur = xmlEscape(inv.currency);
  const money = (tag: string, v: number): string => `<cbc:${tag} currencyID="${cur}">${n2(v)}</cbc:${tag}>`;

  const taxSubtotals = inv.taxRows
    .map(
      (r) =>
        '    <cac:TaxSubtotal>' +
        money('TaxableAmount', r.net) +
        money('TaxAmount', r.vat) +
        `<cbc:Percent>${n2(r.vatRate)}</cbc:Percent>` +
        '<cac:TaxCategory><cac:TaxScheme><cbc:Name>KDV</cbc:Name><cbc:TaxTypeCode>0015</cbc:TaxTypeCode></cac:TaxScheme></cac:TaxCategory>' +
        '</cac:TaxSubtotal>',
    )
    .join('\n');

  const withholding =
    inv.withholding > 0
      ? [
          '  <cac:WithholdingTaxTotal>',
          `    ${money('TaxAmount', inv.withholding)}`,
          '    <cac:TaxSubtotal>' +
            money('TaxableAmount', inv.vat) +
            money('TaxAmount', inv.withholding) +
            `<cac:TaxCategory><cac:TaxScheme><cbc:Name>KDV TEVKIFAT</cbc:Name><cbc:TaxTypeCode>${DEFAULT_WITHHOLDING_CODE}</cbc:TaxTypeCode></cac:TaxScheme></cac:TaxCategory>` +
            '</cac:TaxSubtotal>',
          '  </cac:WithholdingTaxTotal>',
        ].join('\n')
      : '';

  const lines = inv.lines
    .map((l) =>
      [
        '  <cac:InvoiceLine>',
        `    <cbc:ID>${l.seq}</cbc:ID>`,
        `    <cbc:InvoicedQuantity unitCode="${xmlEscape(l.unitCode)}">${l.quantity}</cbc:InvoicedQuantity>`,
        `    ${money('LineExtensionAmount', l.net)}`,
        '    <cac:TaxTotal>' +
          money('TaxAmount', l.vat) +
          '<cac:TaxSubtotal>' +
          money('TaxableAmount', l.net) +
          money('TaxAmount', l.vat) +
          `<cbc:Percent>${n2(l.vatRate)}</cbc:Percent>` +
          '<cac:TaxCategory><cac:TaxScheme><cbc:Name>KDV</cbc:Name><cbc:TaxTypeCode>0015</cbc:TaxTypeCode></cac:TaxScheme></cac:TaxCategory>' +
          '</cac:TaxSubtotal></cac:TaxTotal>',
        `    <cac:Item><cbc:Name>${xmlEscape(l.name)}</cbc:Name></cac:Item>`,
        `    <cac:Price><cbc:PriceAmount currencyID="${cur}">${price(l.unitPrice)}</cbc:PriceAmount></cac:Price>`,
        '  </cac:InvoiceLine>',
      ].join('\n'),
    )
    .join('\n');

  return (
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"' +
        ' xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"' +
        ' xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">',
      '  <cbc:UBLVersionID>2.1</cbc:UBLVersionID>',
      '  <cbc:CustomizationID>TR1.2</cbc:CustomizationID>',
      `  <cbc:ProfileID>${xmlEscape(inv.profile)}</cbc:ProfileID>`,
      `  <cbc:ID>${xmlEscape(inv.id)}</cbc:ID>`,
      '  <cbc:CopyIndicator>false</cbc:CopyIndicator>',
      `  <cbc:UUID>${xmlEscape(inv.uuid)}</cbc:UUID>`,
      `  <cbc:IssueDate>${inv.issueDate}</cbc:IssueDate>`,
      `  <cbc:IssueTime>${inv.issueTime}</cbc:IssueTime>`,
      `  <cbc:InvoiceTypeCode>${xmlEscape(inv.typeCode)}</cbc:InvoiceTypeCode>`,
      inv.note ? `  <cbc:Note>${xmlEscape(inv.note)}</cbc:Note>` : '',
      `  <cbc:DocumentCurrencyCode>${cur}</cbc:DocumentCurrencyCode>`,
      `  <cbc:LineCountNumeric>${inv.lines.length}</cbc:LineCountNumeric>`,
      party('AccountingSupplierParty', inv.supplier),
      party('AccountingCustomerParty', inv.customer),
      '  <cac:TaxTotal>',
      `    ${money('TaxAmount', inv.vat)}`,
      taxSubtotals,
      '  </cac:TaxTotal>',
      withholding,
      '  <cac:LegalMonetaryTotal>',
      `    ${money('LineExtensionAmount', inv.net)}`,
      `    ${money('TaxExclusiveAmount', inv.net)}`,
      `    ${money('TaxInclusiveAmount', inv.grand)}`,
      `    ${money('PayableAmount', inv.payable)}`,
      '  </cac:LegalMonetaryTotal>',
      lines,
      '</Invoice>',
    ]
      .filter((l) => l !== '')
      .join('\n') + '\n'
  );
}
