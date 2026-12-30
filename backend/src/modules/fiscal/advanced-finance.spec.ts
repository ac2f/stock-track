import { ShopContext } from '../../common/shop/shop-context';
import { CustomersService } from '../customers/services/customers.service';
import { DocumentHtmlService } from '../documents/services/document-html.service';
import { DOC_DISCLAIMER } from '../documents/services/document-model';
import { FiscalService } from './fiscal.service';

const SHOP = '00000000-0000-4000-8000-0000000000aa';
const finance = (vatEnabled: boolean) => ({
  vatEnabled,
  vatDefaultRate: 20,
  vatPriceMode: 'excluded' as const,
  defaultPaymentTermDays: 0,
});

/** Gelişmiş mali özellikler (docs/MALI.md): varsayılan kapalı; kapalıyken eski davranış birebir sürer. */
describe('gelişmiş mali özellikler kapısı', () => {
  const run = <T>(fn: () => Promise<T>) => ShopContext.run({ shopId: SHOP }, fn);

  it('işletmede KDV ayarı açık olsa bile özellik kapalıyken KDV kapalı döner', async () => {
    const access = { advancedFinanceOf: jest.fn(async () => false) };
    const fiscal = new FiscalService({ getFinance: async () => finance(true) } as never, access as never);
    await expect(run(() => fiscal.finance())).resolves.toMatchObject({ vatEnabled: false });
    // KDV kapalı → hesap çağıranın eski yoluna düşer (null).
    await expect(run(() => fiscal.computeVat('excluded', [{ amount: 100, vatRate: 20 } as never]))).resolves.toBeNull();
  });

  it('özellik açıkken ayar olduğu gibi geçer', async () => {
    const access = { advancedFinanceOf: jest.fn(async () => true) };
    const fiscal = new FiscalService({ getFinance: async () => finance(true) } as never, access as never);
    await expect(run(() => fiscal.finance())).resolves.toMatchObject({ vatEnabled: true });
  });

  it('transaction içinde (manager ile) aynı bağlantıdan okunur', async () => {
    const access = { advancedFinanceOf: jest.fn(async () => false) };
    const manager = {
      query: jest.fn(async () => [{ vat_enabled: true, vat_default_rate: '20', vat_price_mode: 'excluded', default_payment_term_days: 0 }]),
    };
    const fiscal = new FiscalService({} as never, access as never);
    await expect(run(() => fiscal.finance(manager as never))).resolves.toMatchObject({ vatEnabled: false });
    expect(access.advancedFinanceOf).toHaveBeenCalledWith(SHOP, manager);
  });

  it('kredi limiti alanı kapalıyken yok sayılır, açıkken yazılır', async () => {
    const build = (on: boolean) => {
      const saved: Record<string, unknown>[] = [];
      const customer: Record<string, unknown> = { id: 'c1', creditLimit: null };
      const repo = {
        findOne: jest.fn(async () => customer),
        update: jest.fn(async (_id: string, set: Record<string, unknown>) => void saved.push({ ...set })),
      };
      const service = new CustomersService(
        repo as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        { advancedFinanceOf: async () => on } as never,
      );
      return { service, saved };
    };
    const off = build(false);
    await run(() => off.service.update('c1', { creditLimit: 5000, name: 'Yeni' } as never));
    expect(off.saved[0]).toEqual({ name: 'Yeni' });
    const on = build(true);
    await run(() => on.service.update('c1', { creditLimit: 5000 } as never));
    expect(on.saved[0]).toMatchObject({ creditLimit: 5000 });
  });
});

describe('satış fişi: belge numarası gösterimi ve altbilgi', () => {
  const sale = {
    id: 'abcdef12-0000-4000-8000-000000000000',
    docNo: 'SAT-2026-000007',
    saleDate: new Date('2026-03-01T10:00:00Z'),
    currency: 'TRY',
    saleTotal: 100,
    ownerAmount: 0,
    businessMargin: 10,
    vatMode: 'none',
    withholdingTotal: 0,
    dueDate: null,
    items: [{ itemName: 'Pleksi', quantity: 1, unitPrice: 100, lineTotal: 100 }],
    buyerCustomer: { name: 'Müşteri A' },
  };
  const build = (on: boolean) =>
    new DocumentHtmlService(
      { findOne: jest.fn(async () => sale) } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { getDisplay: async () => ({ statementDetail: 'full', quoteDetail: 'full' }), getBusinessWithLogo: jest.fn(async () => ({ name: 'Atölye', phone: '', address: '', logoPng: null })) } as never,
      {} as never,
      { advancedFinanceOf: async () => on } as never,
    );

  it('kapalıyken SAT-… numarası basılmaz (eski #kimlik gösterimi), açıkken basılır', async () => {
    const off = await ShopContext.run({ shopId: SHOP }, () => build(false).saleHtml('x'));
    expect(off).not.toContain('SAT-2026-000007');
    expect(off).toContain('#abcdef12');
    const on = await ShopContext.run({ shopId: SHOP }, () => build(true).saleHtml('x'));
    expect(on).toContain('SAT-2026-000007');
  });

  it('belge altbilgisi her durumda var; "mali değeri yoktur" başlığı korunur', async () => {
    const html = await ShopContext.run({ shopId: SHOP }, () => build(false).saleHtml('x'));
    expect(html).toContain(DOC_DISCLAIMER);
    expect(html).toContain('SATIŞ ÖZETİ — bilgi amaçlıdır');
    // Müşteriye verilen fişte işletmenin kârı yazmaz.
    expect(html).not.toMatch(/kâr|sahibi payı/i);
  });
});
