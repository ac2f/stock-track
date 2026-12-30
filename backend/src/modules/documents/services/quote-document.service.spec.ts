import { QuoteLineKind, QuoteStatus } from '../../../common/enums/quote-status.enum';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';
import { QUOTE_DISCLAIMER } from './document-model';
import { QuoteDocumentService } from './quote-document.service';

/** Teklif belgesi: KDV kapalıyken çıktı eskisi gibidir, açıkken döküm satırları eklenir (docs/MALI.md). */
describe('QuoteDocumentService — KDV dökümü', () => {
  const quote = (extra: Record<string, unknown> = {}): Record<string, any> => ({
    id: 'q1',
    quoteNo: 'TKF-2026-0001',
    status: QuoteStatus.DRAFT,
    currency: 'TRY',
    quoteDate: new Date('2026-03-01T10:00:00Z'),
    createdAt: new Date('2026-03-01T10:00:00Z'),
    buyerCustomer: { name: 'Müşteri A' },
    subtotal: 100,
    total: 100,
    discountAmount: 0,
    vatMode: 'none',
    netTotal: 0,
    vatTotal: 0,
    withholdingTotal: 0,
    paymentTermDays: 0,
    items: [
      {
        lineKind: QuoteLineKind.SALE,
        itemName: 'Pleksi',
        quantity: 1,
        unitPrice: 100,
        lineTotal: 100,
        billingUnit: MeasurementType.PIECE,
        vatRate: null,
        withholdingTenths: 0,
        netAmount: null,
        vatAmount: null,
      },
    ],
    ...extra,
  });

  function build(q: unknown) {
    return new QuoteDocumentService(
      { findOne: jest.fn(async () => q) } as never,
      {
        getBusiness: jest.fn(async () => ({ name: 'Atölye', phone: '', address: '' })),
        getDisplay: async () => ({ statementDetail: 'full', quoteDetail: 'full' }),
        getBusinessWithLogo: jest.fn(async () => ({ name: 'Atölye', phone: '', address: '', logoPng: null })),
      } as never,
    );
  }

  it('KDV kapalıyken belgede KDV/matrah/vade satırı YOKTUR', async () => {
    const html = await build(quote()).quoteHtml('q1');
    expect(html).not.toMatch(/KDV|Matrah|Ödeme koşulu|tevkifat/i);
    expect(html).toContain('Ara Toplam');
    expect(html).toContain('Genel Toplam');
    expect(html).toContain('100,00 TRY');
  });

  it('KDV açıkken matrah, oran başına KDV, tevkifat ve ödenecek tutar basılır', async () => {
    const q = quote({
      vatMode: 'excluded',
      subtotal: 100,
      netTotal: 100,
      vatTotal: 20,
      withholdingTotal: 10,
      total: 120,
      paymentTermDays: 30,
    });
    q.items[0] = {
      ...q.items[0],
      vatRate: 20,
      withholdingTenths: 5,
      netAmount: 100,
      vatAmount: 20,
    };
    const html = await build(q).quoteHtml('q1');
    expect(html).toContain('Matrah (KDV hariç)');
    expect(html).toContain('KDV %20');
    expect(html).toContain('KDV tevkifatı');
    expect(html).toContain('Ödenecek tutar');
    expect(html).toContain('110,00 TRY');
    expect(html).toContain('Ödeme koşulu: 30 gün vade');
  });

  it('CSV: KDV kapalıyken eski satırlar, açıkken matrah/KDV satırları eklenir', async () => {
    const off = await build(quote()).quoteCsv('q1');
    expect(off).not.toMatch(/Matrah|KDV/);
    const on = await build(quote({ vatMode: 'excluded', netTotal: 100, vatTotal: 20, total: 120 })).quoteCsv(
      'q1',
    );
    expect(on).toMatch(/Matrah/);
  });

  it('teklif HTML ve CSV altbilgisi: "Bu bir fiyat teklifidir"', async () => {
    const html = await build(quote()).quoteHtml('q1');
    expect(html).toContain('Bu bir fiyat teklifidir');
    expect(html).toContain(QUOTE_DISCLAIMER);
    expect(await build(quote()).quoteCsv('q1')).toContain(QUOTE_DISCLAIMER);
  });

  it('küçük parçanın alanı yuvarlanmaz, gece teklifi Türkiye gününe yazılır, şablon açıklaması belgeye girmez', async () => {
    const q = quote({ quoteDate: new Date('2026-12-25T22:30:00Z') });
    Object.assign(q.items[0], { billingUnit: MeasurementType.AREA, widthMm: 150, heightMm: 150, unitPrice: 412.5, lineTotal: 9.28 });
    const html = await build(q).quoteHtml('q1');
    expect(html).toContain('>0,0225<');
    expect(html).toContain('26.12.2026');
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
  });

  it('CSV: ondalık virgüllü, formül başlatan ad etkisiz', async () => {
    const q = quote({ total: 37.5 });
    Object.assign(q.items[0], { itemName: '=1+1', quantity: 3, unitPrice: 12.5, lineTotal: 37.5 });
    const csv = await build(q).quoteCsv('q1');
    expect(csv).toContain("1;Satis;'=1+1;adet;3;12,5;37,5;TRY");
  });
});
