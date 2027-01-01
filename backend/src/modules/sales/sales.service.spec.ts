import { BadRequestException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { MeasurementType } from '../../common/enums/measurement-type.enum';
import { LedgerSourceType } from '../../common/enums/ledger-source-type.enum';
import {
  OwnerSettlementType,
  SaleStockSource,
} from '../../common/enums/sale-source.enum';
import { CreateSaleDto } from './dto/create-sale.dto';
import { SalesService } from './sales.service';
import { FiscalService } from '../fiscal/fiscal.service';
import type { FinanceSettings } from '../settings/settings.service';

/**
 * Konsinye (müşteri malzemesi) satışında cari yansıması.
 *
 * Regresyon: bir müşterinin BİRDEN FAZLA malzemesi satıldığında sahibin
 * bakiyesinden yalnızca tek kalemin tutarı düşüyordu — arayüz yalnızca elle
 * "müşteri malzemesi" seçilen kalemi konsinye işaretlediği, diğerleri "işletme
 * stoğu" olarak gittiği için. Artık kalemin sahibi stok gerçeğinden belirlenir.
 */
describe('SalesService — konsinye satışta sahip payı', () => {
  const OWNER = '11111111-1111-1111-1111-111111111111';
  const BUYER = '22222222-2222-2222-2222-222222222222';
  const PLATE_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const PLATE_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

  /** Adet bazlı (m² hesabı devreye girmesin) sahte stok kalemi. */
  const plate = (id: string, businessQty = 0) => ({
    id,
    measurementType: MeasurementType.PIECE,
    widthMm: null,
    heightMm: null,
    quantityInStock: businessQty,
    name: `Malzeme ${id.slice(0, 1)}`,
  });

  type Credit = { customerId: string; amount: number };

  function buildService(opts: {
    /** plateId → konsinye sahibi müşteri id'leri. */
    owners?: Record<string, string[]>;
    /** plateId → işletmenin kendi stoğu. */
    businessQty?: Record<string, number>;
    /** İşletmenin mali ayarı (verilmezse KDV kapalı: varsayılan). */
    finance?: Partial<FinanceSettings>;
    /** Gelişmiş mali özellikler (kredi limiti vb.) açık mı; varsayılan açık: eski testler aynen geçer. */
    advancedFinance?: boolean;
  }) {
    const credits: Credit[] = [];
    const debits: Credit[] = [];

    const platesService = {
      findOne: jest.fn((id: string) =>
        Promise.resolve(plate(id, opts.businessQty?.[id] ?? 0)),
      ),
      // Satış kalemleri TEK sorguda yüklenir (kalem başına findOne yerine).
      findMany: jest.fn((ids: string[]) =>
        Promise.resolve(new Map([...new Set(ids)].map((id) => [id, plate(id, opts.businessQty?.[id] ?? 0)] as const))),
      ),
      consignmentOwners: jest.fn((ids: string[]) =>
        Promise.resolve(
          new Map(
            ids
              .map((id) => [id, opts.owners?.[id] ?? []] as const)
              .filter(([, o]) => o.length > 0),
          ),
        ),
      ),
      consume: jest.fn(() =>
        Promise.resolve({ widthReducedMm: 0, heightReducedMm: 0 }),
      ),
    };

    const accountService = {
      applyDebit: jest.fn((_m: EntityManager, mv: Credit) => {
        debits.push({ customerId: mv.customerId, amount: mv.amount });
        return Promise.resolve(mv.amount);
      }),
      applyCredit: jest.fn((_m: EntityManager, mv: Credit) => {
        credits.push({ customerId: mv.customerId, amount: mv.amount });
        return Promise.resolve(-mv.amount);
      }),
    };

    const finance = async () => ({
      vatEnabled: false,
      vatDefaultRate: 20,
      vatPriceMode: 'excluded' as const,
      defaultPaymentTermDays: 0,
      ...opts.finance,
    });
    const fiscal = new FiscalService({ getFinance: finance } as never, {} as never);
    // Transaction içinde ayar aynı bağlantıdan okunur (sahte yönetici sorgu bilmez).
    jest.spyOn(fiscal, 'finance').mockImplementation(finance);
    jest.spyOn(fiscal, 'advancedFinance').mockResolvedValue(opts.advancedFinance ?? true);
    jest.spyOn(fiscal, 'nextDocNo').mockResolvedValue('SAT-2026-000001');

    const service = new SalesService(
      {} as never, // salesRepo (persist kullanmıyor)
      platesService as never,
      { forPlates: jest.fn(async () => ({})) } as never, // pricingService
      { findOne: jest.fn(), resolveDefault: jest.fn(() => ({ id: 'wh-1' })) } as never,
      {
        baseCurrency: 'TRY',
        convert: jest.fn((amount: number) =>
          Promise.resolve({ amount, rate: 1 }),
        ),
      } as never,
      { findOne: jest.fn(() => Promise.resolve({ id: 'x' })) } as never,
      accountService as never,
      { emit: jest.fn() } as never,
      {} as never,
      fiscal,
      { get: jest.fn(() => undefined) } as never,
    );

    const manager = {
      create: jest.fn((_entity: unknown, data: unknown) => data),
      save: jest.fn((data: Record<string, unknown>) =>
        Promise.resolve({ id: 'sale-0000-1111', ...data }),
      ),
    } as unknown as EntityManager;

    return { service, manager, credits, debits, platesService, accountService };
  }

  /** İki kalem, ikisi de elle konsinye işaretli → sahip TOPLAM tutarla alacaklanır. */
  it('elle işaretlenen tüm konsinye kalemlerin payını toplar', async () => {
    const { service, manager, credits, debits } = buildService({
      owners: { [PLATE_A]: [OWNER], [PLATE_B]: [OWNER] },
    });
    const dto: CreateSaleDto = {
      buyerCustomerId: BUYER,
      ownerCustomerId: OWNER,
      items: [
        {
          plateId: PLATE_A,
          quantity: 1,
          unitPrice: 1000,
          stockSource: SaleStockSource.CONSIGNMENT_TRACKED,
          ownerSettlement: OwnerSettlementType.COMMISSION_PERCENT,
          commissionPercent: 0,
        },
        {
          plateId: PLATE_B,
          quantity: 1,
          unitPrice: 500,
          stockSource: SaleStockSource.CONSIGNMENT_TRACKED,
          ownerSettlement: OwnerSettlementType.COMMISSION_PERCENT,
          commissionPercent: 0,
        },
      ],
    };

    const { result } = await service.persist(manager, dto, 'user-1');

    expect(debits).toEqual([{ customerId: BUYER, amount: 1500 }]);
    expect(credits).toEqual([{ customerId: OWNER, amount: 1500 }]);
    expect(result.sale.ownerAmount).toBe(1500);
  });

  /**
   * REGRESYON: kalemler "işletme stoğu" olarak gelse de malzemeler müşteriye
   * aitse ikisi de konsinye sayılır → sahip iki kalemin toplamıyla alacaklanır
   * (önceden yalnızca elle işaretlenen tek kalem yansıyordu).
   */
  it('müşteriye ait malzemeleri işletme stoğu gelse de sahibine yansıtır', async () => {
    const { service, manager, credits } = buildService({
      owners: { [PLATE_A]: [OWNER], [PLATE_B]: [OWNER] },
    });
    const dto: CreateSaleDto = {
      buyerCustomerId: BUYER,
      items: [
        {
          plateId: PLATE_A,
          quantity: 1,
          unitPrice: 1000,
          stockSource: SaleStockSource.BUSINESS,
        },
        {
          plateId: PLATE_B,
          quantity: 2,
          unitPrice: 250,
          stockSource: SaleStockSource.BUSINESS,
        },
      ],
    };

    const { result, event } = await service.persist(manager, dto, 'user-1');

    expect(credits).toEqual([{ customerId: OWNER, amount: 1500 }]);
    expect(result.sale.ownerCustomerId).toBe(OWNER);
    expect(event.ownerCustomerId).toBe(OWNER);
    // Komisyon verilmediğinde satışın tamamı sahibe geçer, işletme kârı 0.
    expect(result.sale.businessMargin).toBe(0);
  });

  /** Komisyon yüzdesi verilen kalemde yalnızca komisyon işletmede kalır. */
  describe('teklif yazıldıktan sonra sahibi değişen mal', () => {
    const YENI = '33333333-3333-3333-3333-333333333333';
    const isaretli = (plateId: string) => ({
      plateId, quantity: 1, unitPrice: 1000, stockSource: SaleStockSource.CONSIGNMENT_TRACKED,
      ownerSettlement: OwnerSettlementType.COMMISSION_PERCENT, commissionPercent: 10,
    });
    const sat = async (opts: Parameters<typeof buildService>[0], plates = [PLATE_A]) => {
      const b = buildService(opts);
      const r = await b.service.persist(b.manager, { buyerCustomerId: BUYER, ownerCustomerId: OWNER, items: plates.map(isaretli) }, 'u1');
      return { ...b, sale: r.result.sale };
    };

    it('işletmeye devredilen malın satışı eski sahibe yazılmaz, işletme stoğundan düşer', async () => {
      const { credits, platesService, sale } = await sat({ businessQty: { [PLATE_A]: 10 } });
      expect(credits).toEqual([]);
      expect(platesService.consume).toHaveBeenCalledWith(expect.objectContaining({ ownerCustomerId: null }));
      expect(sale).toMatchObject({ ownerCustomerId: undefined, ownerAmount: 0, businessMargin: 1000 });
    });

    it('başka müşteriye devredilen malın payı yeni sahibine yazılır', async () => {
      const { credits, platesService } = await sat({ owners: { [PLATE_A]: [YENI] } });
      expect(credits).toEqual([{ customerId: YENI, amount: 900 }]);
      expect(platesService.consume).toHaveBeenCalledWith(expect.objectContaining({ ownerCustomerId: YENI }));
    });

    it('sahibinde hâlâ varsa ya da mal tükendiyse sahibi değişmez', async () => {
      for (const o of [{ owners: { [PLATE_A]: [OWNER] }, businessQty: { [PLATE_A]: 5 } }, {}]) {
        expect((await sat(o)).credits).toEqual([{ customerId: OWNER, amount: 900 }]);
      }
    });

    it('bir kalem eski, biri yeni sahibindeyse satış reddedilir', async () => {
      await expect(sat({ owners: { [PLATE_A]: [OWNER], [PLATE_B]: [YENI] } }, [PLATE_A, PLATE_B])).rejects.toThrow(BadRequestException);
    });
  });

  describe('müşterinin stokta kayıtlı olmayan malı', () => {
    const kayitsiz = (p: object = {}) => ({
      itemName: 'Pleksi 5 mm', billingUnit: MeasurementType.PIECE, quantity: 2, unitPrice: 1000,
      stockSource: SaleStockSource.THIRD_PARTY_UNTRACKED, ownerSettlement: OwnerSettlementType.COMMISSION_PERCENT, commissionPercent: 20, ...p,
    });
    const sat = async (items: object[], ownerCustomerId: string | undefined = OWNER, owners = {}) => {
      const b = buildService({ owners });
      const r = await b.service.persist(b.manager, { buyerCustomerId: BUYER, ownerCustomerId, items } as CreateSaleDto, 'u1');
      return { ...b, sale: r.result.sale };
    };

    it('alıcı tutarın tamamını borçlanır, sahibine payı yazılır, stoğa dokunulmaz', async () => {
      const { credits, debits, platesService, sale } = await sat([kayitsiz()]);
      expect(debits).toEqual([{ customerId: BUYER, amount: 2000 }]);
      expect(credits).toEqual([{ customerId: OWNER, amount: 1600 }]);
      expect(platesService.consume).not.toHaveBeenCalled();
      expect(sale).toMatchObject({ ownerCustomerId: OWNER, ownerAmount: 1600, businessMargin: 400, warehouseId: undefined });
      expect(sale.items[0]).toMatchObject({ plateId: null, itemName: 'Pleksi 5 mm', stockSource: SaleStockSource.THIRD_PARTY_UNTRACKED, ownerAmount: 1600 });
    });

    it('sahibine net tutar yazılabilir; yanındaki işletme malı ve serbest kalem paya girmez', async () => {
      const { credits } = await sat([
        kayitsiz({ ownerSettlement: OwnerSettlementType.MANUAL_AMOUNT, commissionPercent: undefined, ownerAmount: 750 }),
        { itemName: 'Dekota', billingUnit: MeasurementType.PIECE, quantity: 1, unitPrice: 500 },
      ]);
      expect(credits).toEqual([{ customerId: OWNER, amount: 750 }]);
    });

    it('serbest kalemde yanlışlıkla gelen başka kaynak yok sayılır', async () => {
      const { credits, sale } = await sat([kayitsiz({ stockSource: SaleStockSource.CONSIGNMENT_TRACKED })], undefined);
      expect(credits).toEqual([]);
      expect(sale.items[0].stockSource).toBeNull();
    });

    it('sahibi yazılmamışsa ya da stoktaki mal başka sahibinse reddedilir', async () => {
      const b = buildService({});
      await expect(b.service.persist(b.manager, { buyerCustomerId: BUYER, items: [kayitsiz()] } as CreateSaleDto, 'u1')).rejects.toThrow('malzeme sahibi');
      await expect(sat([kayitsiz(), { plateId: PLATE_A, quantity: 1, unitPrice: 10 }], OWNER, { [PLATE_A]: ['baska'] })).rejects.toThrow('farklı müşterilere');
    });
  });

  it('komisyonlu kalemde sahibe komisyon düşülmüş tutar yansır', async () => {
    const { service, manager, credits } = buildService({
      owners: { [PLATE_A]: [OWNER], [PLATE_B]: [OWNER] },
    });
    const dto: CreateSaleDto = {
      buyerCustomerId: BUYER,
      ownerCustomerId: OWNER,
      items: [
        {
          plateId: PLATE_A,
          quantity: 1,
          unitPrice: 1000,
          stockSource: SaleStockSource.CONSIGNMENT_TRACKED,
          ownerSettlement: OwnerSettlementType.COMMISSION_PERCENT,
          commissionPercent: 10,
        },
        // İşaretsiz kalem: sahibi stoktan bulunur, komisyonsuz (tamamı sahibe).
        { plateId: PLATE_B, quantity: 1, unitPrice: 500 },
      ],
    };

    await service.persist(manager, dto, 'user-1');

    expect(credits).toEqual([{ customerId: OWNER, amount: 900 + 500 }]);
  });

  /** İşletmenin de stoğu olan kalem belirsizdir → sahibine yansıtılmaz. */
  it('işletme stoğu bulunan malzemeyi otomatik konsinyeye çevirmez', async () => {
    const { service, manager, credits } = buildService({
      owners: { [PLATE_A]: [OWNER] },
      businessQty: { [PLATE_A]: 5 },
    });
    const dto: CreateSaleDto = {
      buyerCustomerId: BUYER,
      items: [
        {
          plateId: PLATE_A,
          quantity: 1,
          unitPrice: 1000,
          stockSource: SaleStockSource.BUSINESS,
        },
      ],
    };

    const { result } = await service.persist(manager, dto, 'user-1');

    expect(credits).toEqual([]);
    expect(result.sale.ownerAmount).toBe(0);
  });

  /** Farklı müşterilere ait malzemeler tek satışa sığmaz (tek sahip modeli). */
  it('farklı sahiplere ait malzemeler aynı satışta reddedilir', async () => {
    const OTHER = '33333333-3333-3333-3333-333333333333';
    const { service, manager } = buildService({
      owners: { [PLATE_A]: [OWNER], [PLATE_B]: [OTHER] },
    });
    const dto: CreateSaleDto = {
      buyerCustomerId: BUYER,
      items: [
        { plateId: PLATE_A, quantity: 1, unitPrice: 100 },
        { plateId: PLATE_B, quantity: 1, unitPrice: 100 },
      ],
    };

    await expect(service.persist(manager, dto, 'user-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  /** Konsinye kalemlerin stoğu SAHİBİNDEN düşer (işletme stoğundan değil). */
  it('otomatik konsinye kalemde stok sahibin hesabından düşer', async () => {
    const { service, manager, platesService } = buildService({
      owners: { [PLATE_A]: [OWNER] },
    });
    const dto: CreateSaleDto = {
      buyerCustomerId: BUYER,
      items: [
        {
          plateId: PLATE_A,
          quantity: 3,
          unitPrice: 100,
          stockSource: SaleStockSource.BUSINESS,
        },
      ],
    };

    await service.persist(manager, dto, 'user-1');

    expect(platesService.consume).toHaveBeenCalledWith(
      expect.objectContaining({ plateId: PLATE_A, ownerCustomerId: OWNER }),
    );
  });

  /** Alıcının borcu her zaman satışın tamamı kadar artar. */
  it('alıcı satışın tamamı kadar borçlanır', async () => {
    const { service, manager, debits } = buildService({
      owners: { [PLATE_A]: [OWNER] },
    });
    const dto: CreateSaleDto = {
      buyerCustomerId: BUYER,
      items: [{ plateId: PLATE_A, quantity: 4, unitPrice: 125 }],
    };

    await service.persist(manager, dto, 'user-1');

    expect(debits).toEqual([
      expect.objectContaining({ customerId: BUYER, amount: 500 }),
    ]);
  });

  /** Defter hareketleri satışa bağlanır (satış geri alınınca temizlenebilsin). */
  it('alıcı borcunu ve sahip payını satış kaynağına bağlar', async () => {
    const { service, manager, accountService } = buildService({
      owners: { [PLATE_A]: [OWNER] },
    });
    const dto: CreateSaleDto = {
      buyerCustomerId: BUYER,
      items: [{ plateId: PLATE_A, quantity: 1, unitPrice: 100 }],
    };

    const { result } = await service.persist(manager, dto, 'user-1');

    for (const call of [
      accountService.applyDebit.mock.calls[0],
      accountService.applyCredit.mock.calls[0],
    ]) {
      expect(call[1]).toMatchObject({
        sourceType: LedgerSourceType.SALE,
        sourceId: result.sale.id,
      });
    }
  });

  describe('KDV (docs/MALI.md)', () => {
    const baseDto = (extra: Partial<CreateSaleDto> = {}): CreateSaleDto => ({
      buyerCustomerId: BUYER,
      items: [
        { itemName: 'Pleksi', quantity: 3, unitPrice: 33.33 },
        { itemName: 'Folyo', quantity: 1, unitPrice: 10 },
      ],
      ...extra,
    });

    it('KDV kapalıyken (varsayılan) toplam, cari borcu ve belge alanları ESKİSİ GİBİDİR', async () => {
      const { service, manager, debits } = buildService({});
      const { result } = await service.persist(manager, baseDto(), 'u1');
      // 3 × 33,33 = 99,99 + 10 = 109,99 — hiçbir KDV yok.
      expect(result.sale.saleTotal).toBe(109.99);
      expect(debits).toEqual([{ customerId: BUYER, amount: 109.99 }]);
      const sale = result.sale as unknown as Record<string, unknown>;
      expect(sale.docNo).toBe('SAT-2026-000001');
      expect(sale.vatMode).toBe('none');
      expect(sale.vatTotal).toBe(0);
      expect(sale.netTotal).toBe(0);
      expect(sale.withholdingTotal).toBe(0);
      const items = result.sale.items as unknown as Record<string, unknown>[];
      expect(items.every((i) => i.vatRate === null && i.withholdingTenths === 0)).toBe(true);
    });

    it('KDV kapalıyken istekte gelen oran/biçim yok sayılır (toplam değişmez)', async () => {
      const { service, manager } = buildService({});
      const dto = baseDto({ vatMode: 'included' });
      dto.items[0].vatRate = 20;
      dto.items[0].withholdingTenths = 5;
      const { result } = await service.persist(manager, dto, 'u1');
      expect(result.sale.saleTotal).toBe(109.99);
    });

    it('KDV açık + hariç: matrah + KDV = genel toplam; cariye genel toplam yazılır', async () => {
      const { service, manager, debits } = buildService({ finance: { vatEnabled: true } });
      const { result } = await service.persist(manager, baseDto(), 'u1');
      const sale = result.sale as unknown as Record<string, number | string>;
      // 99,99 × %20 = 20,00 (19,998) ; 10 × %20 = 2,00  → KDV 22,00
      expect(sale.vatMode).toBe('excluded');
      expect(sale.netTotal).toBe(109.99);
      expect(sale.vatTotal).toBe(22);
      expect(sale.saleTotal).toBe(131.99);
      expect(debits).toEqual([{ customerId: BUYER, amount: 131.99 }]);
    });

    it('KDV açık + dahil + tevkifat: cariye genel toplamdan tevkifat düşülmüş tutar yazılır', async () => {
      const { service, manager, debits } = buildService({ finance: { vatEnabled: true } });
      const dto: CreateSaleDto = {
        buyerCustomerId: BUYER,
        vatMode: 'included',
        items: [{ itemName: 'Hizmet', quantity: 1, unitPrice: 120, vatRate: 20, withholdingTenths: 5 }],
      };
      const { result } = await service.persist(manager, dto, 'u1');
      const sale = result.sale as unknown as Record<string, number | string>;
      // 120 dahil → matrah 100, KDV 20, tevkifat 5/10 × 20 = 10
      expect(sale.netTotal).toBe(100);
      expect(sale.vatTotal).toBe(20);
      expect(sale.withholdingTotal).toBe(10);
      expect(sale.saleTotal).toBe(120);
      expect(debits).toEqual([{ customerId: BUYER, amount: 110 }]);
    });

    it("istekte vatMode 'none' ise KDV açık olsa da KDV eklenmez", async () => {
      const { service, manager } = buildService({ finance: { vatEnabled: true } });
      const { result } = await service.persist(manager, baseDto({ vatMode: 'none' }), 'u1');
      expect(result.sale.saleTotal).toBe(109.99);
    });

    it('geçersiz KDV oranı 400 döner', async () => {
      const { service, manager } = buildService({ finance: { vatEnabled: true } });
      const dto = baseDto();
      dto.items[0].vatRate = 20.123;
      await expect(service.persist(manager, dto, 'u1')).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('kredi limiti ve vade', () => {
    const dto: CreateSaleDto = {
      buyerCustomerId: BUYER,
      items: [{ itemName: 'Pleksi', quantity: 1, unitPrice: 500 }],
    };
    const withCustomer = (m: EntityManager, c: Record<string, unknown>) => {
      (m as unknown as { findOne: jest.Mock }).findOne = jest.fn(async () => c);
      return m;
    };

    it('limit aşılırsa satış kaydedilmez ve cari borçlanmaz (409)', async () => {
      const { service, manager, debits } = buildService({});
      withCustomer(manager, { creditLimit: 1000, currentBalance: 800 });
      await expect(
        service.persist(manager, dto, 'u1', { credit: { canOverride: true } }),
      ).rejects.toMatchObject({ response: { code: 'CREDIT_LIMIT_EXCEEDED' } });
      expect(debits).toEqual([]);
    });

    it('yönetici creditOverride ile geçer; yönetici olmayan 403 alır', async () => {
      const a = buildService({});
      withCustomer(a.manager, { creditLimit: 1000, currentBalance: 800 });
      await a.service.persist(a.manager, { ...dto, creditOverride: true }, 'u1', { credit: { canOverride: true } });
      expect(a.debits).toEqual([{ customerId: BUYER, amount: 500 }]);

      const b = buildService({});
      withCustomer(b.manager, { creditLimit: 1000, currentBalance: 800 });
      await expect(
        b.service.persist(b.manager, { ...dto, creditOverride: true }, 'u1', { credit: { canOverride: false } }),
      ).rejects.toMatchObject({ status: 403 });
    });

    it('credit seçeneği verilmezse (ör. dükkânlar arası aktarım) denetlenmez', async () => {
      const { service, manager, debits } = buildService({});
      withCustomer(manager, { creditLimit: 1, currentBalance: 800 });
      await service.persist(manager, dto, 'u1');
      expect(debits).toHaveLength(1);
    });

    it('vade: belgedeki gün, yoksa müşteri varsayılanı, yoksa işletme varsayılanı', async () => {
      const a = buildService({ finance: { defaultPaymentTermDays: 15 } });
      const r1 = await a.service.persist(a.manager, { ...dto, saleDate: '2026-03-01T10:00:00' }, 'u1');
      expect((r1.result.sale as unknown as Record<string, unknown>).paymentTermDays).toBe(15);
      expect((r1.result.sale as unknown as Record<string, unknown>).dueDate).toBe('2026-03-16');
      const r2 = await a.service.persist(
        a.manager,
        { ...dto, saleDate: '2026-03-01T10:00:00', paymentTermDays: 45 },
        'u1',
      );
      expect((r2.result.sale as unknown as Record<string, unknown>).dueDate).toBe('2026-04-15');
    });
  });

  it('teklif dönüşümünde tükenip stoktan kalkmış tabaka da okunur; doğrudan satışta okunmaz', async () => {
    const { service, manager } = buildService({});
    const findMany = (service as unknown as { platesService: { findMany: jest.Mock } }).platesService.findMany;
    const dto = { buyerCustomerId: BUYER, items: [{ plateId: PLATE_A, quantity: 1, unitPrice: 10 }] };
    await service.persist(manager, dto, 'u1', { allowNegativeStock: true });
    await service.persist(manager, dto, 'u1');
    expect(findMany.mock.calls.map((c) => c[1])).toEqual([true, false]);
  });
});
