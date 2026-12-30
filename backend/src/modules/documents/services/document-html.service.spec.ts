import { ShopContext } from '../../../common/shop/shop-context';
import { DocumentHtmlService } from './document-html.service';

const SHOP = '00000000-0000-4000-8000-000000000001';

function build(over: { sale?: unknown; job?: unknown; expenses?: unknown[] }) {
  const service = new DocumentHtmlService(
    { findOne: async () => over.sale } as never,
    { findOne: async () => over.job } as never,
    {} as never,
    { findExpenses: async () => ({ items: over.expenses }), summary: async () => ({ total: 10, byCategory: [] }) } as never,
    {} as never,
    { getDisplay: async () => ({ statementDetail: 'full', quoteDetail: 'full' }), getBusinessWithLogo: async () => ({ name: 'Atölye', defaultCurrency: 'TRY', logoPng: null }) } as never,
    {} as never,
  );
  return <T>(fn: (s: DocumentHtmlService) => Promise<T>) => ShopContext.run({ shopId: SHOP }, () => fn(service));
}
const cells = (html: string) => [...html.matchAll(/<td[^>]*>([^<]*)<\/td>/g)].map((m) => m[1]);

const sale = (items: unknown[], over = {}) => ({
  id: 'abcdef12-0000-4000-8000-000000000000',
  saleDate: new Date('2026-12-25T22:30:00Z'),
  currency: 'TRY',
  saleTotal: 100,
  ownerAmount: 60,
  businessMargin: 40,
  vatMode: 'none',
  items,
  buyerCustomer: { name: 'Müşteri A' },
  ...over,
});

describe('DocumentHtmlService', () => {
  it('müşteriye verilen satış fişinde işletme kârı ve sahip payı yazmaz', async () => {
    const html = await build({ sale: sale([{ itemName: 'Vida', quantity: 1, unitPrice: 100, lineTotal: 100 }]) })((s) => s.saleHtml('x'));
    expect(html).not.toMatch(/kârı|sahibi payı/);
    expect(cells(html)).toContain('100,00 TRY');
  });

  it('gece işlemi Türkiye gününe yazılır (sunucu UTC)', async () => {
    const html = await build({ sale: sale([]) })((s) => s.saleHtml('x'));
    expect(html).toContain('Tarih: 26.12.2026');
  });

  it('satış satırında miktar × birim fiyat tutarı verir: alan, birim ve asgari yazılır', async () => {
    const area = { itemName: 'Pleksi', billingUnit: 'area', quantity: 1, unitPrice: 412.5 };
    const html = await build({
      sale: sale([
        { ...area, widthMm: 150, heightMm: 150, lineTotal: 9.28 },
        { ...area, widthMm: 150, heightMm: 150, lineTotal: 103.13 },
        { itemName: 'Şerit', billingUnit: 'length', quantity: 2.5, unitPrice: 10, lineTotal: 25 },
      ]),
    })((s) => s.saleHtml('x'));
    expect(cells(html)).toEqual(expect.arrayContaining(['1 adet · 0,0225 m²', '1 adet · 0,25 m² (asgari)', '2,5 metre']));
  });

  it('yuvarlanmış birim fiyatın farkı asgari sanılmaz', async () => {
    const html = await build({ sale: sale([{ itemName: 'Vida', quantity: 300, unitPrice: 3.33, lineTotal: 1000 }]) })((s) => s.saleHtml('x'));
    expect(cells(html)).toContain('300 adet');
  });

  it('iş fişinde indirim satırı vardır: satırlar genel toplamı verir', async () => {
    const job = { id: 'abcdef12', processedAt: new Date(), billingUnit: 'piece', currency: 'TRY', title: 'Montaj', quantityValue: 3, ratePerUnit: 100.5 };
    const run = (over: object) => build({ job: { ...job, ...over } })((s) => s.processingHtml('x'));
    expect(cells(await run({ laborCost: 301.5, extraCost: 20, totalCost: 271.5 }))).toEqual(expect.arrayContaining(['İndirim', '−50,00 TRY', '271,50 TRY']));
    expect(cells(await run({ laborCost: 301.5, extraCost: 20, totalCost: 321.5 }))).not.toContain('İndirim');
  });

  it('iş fişinde parça adedi yazılır', async () => {
    const job = { id: 'abcdef12', processedAt: new Date(), currency: 'TRY', plateId: 'p', title: 'Kesim', ratePerUnit: 100, laborCost: 50, totalCost: 50 };
    const run = (over: object) => build({ job: { ...job, ...over } })((s) => s.processingHtml('x'));
    expect(cells(await run({ billingUnit: 'area', quantity: '10.00', quantityValue: 0.5 }))).toContain('10 adet · 0,5 m²');
    expect(cells(await run({ billingUnit: 'length', quantity: 12, quantityValue: 12 }))).toContain('12 metre');
  });

  it('gider raporunda tarih Türkçe yazılır', async () => {
    const html = await build({ expenses: [{ expenseDate: '2026-12-27', amount: 10 }] })((s) => s.expensesReportHtml({} as never));
    expect(cells(html)).toContain('27.12.2026');
  });
});
