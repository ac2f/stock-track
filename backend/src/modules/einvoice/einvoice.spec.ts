import { withDraftNotice } from './einvoice.service';
import { BadRequestException } from '@nestjs/common';
import { MeasurementType } from '../../common/enums/measurement-type.enum';
import { EInvoiceService } from './einvoice.service';
import { NullProvider } from './null-provider';
import { buildUblTrInvoice, xmlEscape } from './ubl-tr.builder';

const sale = (extra: Record<string, unknown> = {}) => ({
  id: '5b1f6c2e-0000-4000-8000-000000000001',
  docNo: 'SAT-2026-000123',
  currency: 'TRY',
  saleDate: new Date('2026-03-05T09:30:15Z'),
  vatMode: 'excluded',
  netTotal: 100,
  vatTotal: 20,
  withholdingTotal: 10,
  saleTotal: 120,
  note: 'A & B <test>',
  buyerCustomer: {
    name: 'Ali',
    companyName: 'Ali Reklam Ltd.',
    taxNumber: '1234567890',
    address: 'Konya',
    phone: '0332',
  },
  items: [
    {
      itemName: 'Pleksi 3mm',
      billingUnit: MeasurementType.PIECE,
      quantity: 2,
      unitPrice: 50,
      lineTotal: 100,
      vatRate: 20,
      netAmount: 100,
      vatAmount: 20,
      withholdingTenths: 5,
    },
  ],
  ...extra,
});

function build(s: unknown) {
  return new EInvoiceService(
    { findOne: jest.fn(async () => s) } as never,
    {
      getBusiness: jest.fn(async () => ({
        name: 'Atölye',
        taxNo: '9876543210',
        address: 'Ankara',
        phone: '0312',
      })),
    } as never,
    new NullProvider(),
  );
}

describe('e-Fatura hazırlığı', () => {
  it('xmlEscape özel karakterleri kaçırır', () => {
    expect(xmlEscape(`a&b<c>"d"'e'`)).toBe('a&amp;b&lt;c&gt;&quot;d&quot;&apos;e&apos;');
  });

  it('UBL-TR 2.1 iskeleti: sürüm, özelleştirme, kimlikler, vergi ve toplamlar', async () => {
    const xml = await build(sale()).xmlForSale('x');
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<cbc:UBLVersionID>2.1</cbc:UBLVersionID>');
    expect(xml).toContain('<cbc:CustomizationID>TR1.2</cbc:CustomizationID>');
    expect(xml).toContain('<cbc:ProfileID>TEMELFATURA</cbc:ProfileID>');
    expect(xml).toContain('<cbc:ID>SAT-2026-000123</cbc:ID>');
    expect(xml).toContain('<cbc:UUID>5b1f6c2e-0000-4000-8000-000000000001</cbc:UUID>');
    expect(xml).toContain('<cbc:IssueDate>2026-03-05</cbc:IssueDate>');
    expect(xml).toContain('<cbc:InvoiceTypeCode>TEVKIFAT</cbc:InvoiceTypeCode>');
    expect(xml).toContain('<cbc:ID schemeID="VKN">9876543210</cbc:ID>');
    expect(xml).toContain('<cbc:TaxTypeCode>0015</cbc:TaxTypeCode>');
    expect(xml).toContain('<cbc:Percent>20.00</cbc:Percent>');
    expect(xml).toContain('<cbc:TaxAmount currencyID="TRY">20.00</cbc:TaxAmount>');
    expect(xml).toContain('<cac:WithholdingTaxTotal>');
    expect(xml).toContain('<cbc:PayableAmount currencyID="TRY">110.00</cbc:PayableAmount>');
    expect(xml).toContain('<cbc:TaxInclusiveAmount currencyID="TRY">120.00</cbc:TaxInclusiveAmount>');
    expect(xml).toContain('<cbc:InvoicedQuantity unitCode="C62">2</cbc:InvoicedQuantity>');
    expect(xml).toContain('<cbc:Note>A &amp; B &lt;test&gt;</cbc:Note>');
  });

  it('miktar × birim fiyat satır tutarını verir; birim fiyatlandırma biriminden, gün Türkiye gününden', async () => {
    const line = { vatRate: 20, vatAmount: 0 };
    const items = [
      // Adetle satılan tabaka m² yazılmaz.
      { ...line, itemName: 'Levha', plate: undefined, billingUnit: 'piece', quantity: 1, unitPrice: 900, lineTotal: 900, netAmount: 900 },
      { ...line, itemName: 'Pleksi', billingUnit: 'area', widthMm: 150, heightMm: 150, quantity: 3, unitPrice: 412.55, lineTotal: 27.85, netAmount: 27.85 },
      { ...line, itemName: 'Vida', billingUnit: 'piece', quantity: 300, unitPrice: 3.33, lineTotal: 1000, netAmount: 1000 },
      { ...line, itemName: 'Tabaka', plate: { name: 'Tabaka', measurementType: 'area' }, billingUnit: 'piece', quantity: 2, unitPrice: 10, lineTotal: 20, netAmount: 20 },
    ];
    const svc = build(sale({ items, saleDate: new Date('2026-12-31T22:30:00Z') }));
    const model = await svc.modelForSale('x');
    expect(model.lines.map((l) => [l.unitCode, l.quantity])).toEqual([['C62', 1], ['MTK', 0.0675], ['C62', 300], ['C62', 2]]);
    expect([model.issueDate, model.issueTime]).toEqual(['2027-01-01', '01:30:00']);
    const xml = await svc.xmlForSale('x');
    const prices = [...xml.matchAll(/<cbc:PriceAmount[^>]*>([^<]*)/g)].map((m) => m[1]);
    expect(prices[0]).toBe('900.00');
    model.lines.forEach((l, i) => expect(l.quantity * Number(prices[i])).toBeCloseTo(l.net, 2));
  });

  it('tevkifatsız faturada SATIS tipi ve tevkifat bloğu yok', async () => {
    const xml = await build(sale({ withholdingTotal: 0 })).xmlForSale('x');
    expect(xml).toContain('<cbc:InvoiceTypeCode>SATIS</cbc:InvoiceTypeCode>');
    expect(xml).not.toContain('WithholdingTaxTotal');
  });

  it('üretim saftır: aynı satıştan aynı XML', async () => {
    const svc = build(sale());
    expect(await svc.xmlForSale('x')).toBe(await svc.xmlForSale('x'));
  });

  it("KDV'siz satıştan e-Fatura üretilmez (400)", async () => {
    await expect(build(sale({ vatMode: 'none' })).xmlForSale('x')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('NullProvider göndermez: not_configured döner', async () => {
    const svc = build(sale());
    expect(svc.providerStatus()).toEqual({ name: 'null', configured: false });
    expect((await svc.sendSale('x')).status).toBe('not_configured');
  });

  it('builder doğrudan da çağrılabilir (model → XML)', async () => {
    const model = await build(sale()).modelForSale('x');
    expect(buildUblTrInvoice(model)).toContain('<Invoice');
  });

  it('indirilen taslak XML "geçerli fatura değildir" yorumunu taşır; bildirim başta kalır', () => {
    const out = withDraftNotice('<?xml version="1.0" encoding="UTF-8"?>\n<Invoice/>');
    expect(out.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<!-- TASLAK')).toBe(true);
    expect(out).toContain('geçerli bir fatura değildir');
    expect(out.endsWith('<Invoice/>')).toBe(true);
  });
});
