import { stockTransaction } from '../../common/shop/stock-transaction';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Between,
  DataSource,
  EntityManager,
  FindOptionsWhere,
  LessThanOrEqual,
  MoreThanOrEqual,
  Repository,
} from 'typeorm';
import { LedgerSourceType } from '../../common/enums/ledger-source-type.enum';
import {
  OwnerSettlementType,
  SaleStockSource,
} from '../../common/enums/sale-source.enum';
import {
  buildPaginatedResult,
  PaginatedResult,
} from '../../common/dto/paginated-result';
import { stampLines } from '../../common/utils/line-order';
import { roundMoney, totalAreaM2 } from '../../common/utils/area.util';
import { filterFrom, filterTo } from '../../common/utils/tr-day.util';
import { MeasurementType } from '../../common/enums/measurement-type.enum';
import { MaterialPlate } from '../materials/entities/material-plate.entity';
import {
  businessMarginOf,
  netOwnerSql,
  netSaleSql,
  ownerShareCommission,
  ownerShareManual,
} from './sale-calc.util';
import { PlatesService } from '../materials/services/plates.service';
import { PricingService } from '../materials/services/pricing.service';
import { WarehousesService } from '../warehouses/warehouses.service';
import { CurrencyService } from '../currency/currency.service';
import { CustomersService } from '../customers/services/customers.service';
import { CustomerAccountService } from '../customers/services/customer-account.service';
import { Sale } from './entities/sale.entity';
import { SaleItem } from './entities/sale-item.entity';
import { CreateSaleDto, SaleItemDto } from './dto/create-sale.dto';
import { QuerySaleDto } from './dto/query-sale.dto';
import { ShopContext } from '../../common/shop/shop-context';
import { FiscalService, dueDateOf } from '../fiscal/fiscal.service';
import { DOC_KINDS } from '../fiscal/doc-number';
import { balancesOf } from '../../common/money/currency';
import { assertCreditLimit } from '../fiscal/credit-limit';
import { linkMovements } from '../stock/stock-ledger';
import { lineMaterialName } from '../materials/line-name';

export interface SaleResult {
  sale: Sale;
  buyerBalance: number;
  ownerBalance?: number;
}

export interface SaleCreatedEvent {
  saleId: string;
  buyerCustomerId: string;
  ownerCustomerId?: string;
  baseSaleTotal: number;
  baseOwnerAmount: number;
  businessMargin: number;
}

/** Sahibin payı satış fiyatından hesaplanır; toplam fiyatta kalem fiyatı yoktur. */
export const TOTAL_NEEDS_OWN_STOCK =
  'Toplam fiyatlı teklifte müşteri malı satılamaz: sahibinin payı kalemin fiyatından hesaplanır. Teklifi kalem kalem fiyatlayın.';

@Injectable()
export class SalesService {
  private readonly defaultCurrency: string;
  private readonly defaultWarehouseCode: string;

  constructor(
    @InjectRepository(Sale)
    private readonly salesRepo: Repository<Sale>,
    private readonly platesService: PlatesService,
    private readonly pricingService: PricingService,
    private readonly warehousesService: WarehousesService,
    private readonly currencyService: CurrencyService,
    private readonly customersService: CustomersService,
    private readonly accountService: CustomerAccountService,
    private readonly eventEmitter: EventEmitter2,
    private readonly dataSource: DataSource,
    private readonly fiscal: FiscalService,
    configService: ConfigService,
  ) {
    this.defaultCurrency =
      configService.get<string>('business.defaultCurrency') ?? 'TRY';
    this.defaultWarehouseCode =
      configService.get<string>('business.defaultWarehouseCode') ?? 'MERKEZ';
  }

  /**
   * Satış oluşturur. TEK transaction içinde:
   *  1) kalemleri ve sahip paylarını hesaplar (manuel tutar / komisyon %),
   *  2) stok kaynağına göre stok düşer (kendi / konsinye-takipli / takipsiz),
   *  3) alıcıyı borçlandırır (DEBIT), üçüncü kişi sahibini alacaklandırır (CREDIT),
   *  4) baz para birimine çevirip cariye işler. İşletme kârı = satış − sahip payı.
   */
  async create(
    dto: CreateSaleDto,
    soldById: string,
    opts: { canOverrideCredit?: boolean } = {},
  ): Promise<SaleResult> {
    const { result, event } = await stockTransaction(this.dataSource, (manager) =>
      this.persist(manager, dto, soldById, {
        credit: { canOverride: !!opts.canOverrideCredit },
      }),
    );
    this.eventEmitter.emit('sale.created', event);
    return result;
  }

  /**
   * Satışın çekirdek mantığı — verilen EntityManager içinde çalışır (teklif
   * dönüşümü gibi dış bir transaction'dan da çağrılabilir). `sale.created` olayı
   * BURADA yayınlanmaz; commit sonrası yayınlanmak üzere `event` döndürülür.
   */
  async persist(
    manager: EntityManager,
    dto: CreateSaleDto,
    soldById: string,
    // `credit`: kredi limiti denetimi istenirse (doğrudan satış, teklif dönüşümü); verilmezse denetlenmez.
    // `inTotal`: toplam fiyatlı teklifin satışı; alıcının borcunu teklif kendi toplamıyla yazar (quote-total.ts).
    opts: { allowNegativeStock?: boolean; credit?: { canOverride: boolean }; inTotal?: boolean } = {},
  ): Promise<{ result: SaleResult; event: SaleCreatedEvent }> {
    const buyer = await this.customersService.findOne(dto.buyerCustomerId);

    const currency = (dto.currency ?? this.defaultCurrency).toUpperCase();
    const saleDate = dto.saleDate ? new Date(dto.saleDate) : ShopContext.now();

    // Kalemlerin plakalarını yükle (m² bazlı fiyatlama ölçüm tipine göre yapılır).
    // Serbest (plakasız) kalemler atlanır.
    // Tek sorguda (eskiden kalem başına ayrı sorgu + piyasa fiyatları ilişkisi yükleniyordu).
    // Taahhüt edilmiş satışta (teklif dönüşümü) tabaka bu arada başka işte tükenip stoktan kalkmış olabilir: yine satılır.
    const plateById = await this.platesService.findMany(
      dto.items.map((it) => it.plateId).filter((id): id is string => !!id),
      opts.allowNegativeStock ?? false,
    );

    // Malzemeci fiyatlarına göre müşteriye sağlanan indirim — cari ekstrede
    // "piyasadan %X uygun" olarak görünsün diye satış anında hesaplanır. Kilitlerden (stok, cari) ÖNCE okunur:
    // bu okuma işlemin dışındaki bir bağlantıyla yapılır; kilidi tutarken havuzdan bağlantı beklemek, aynı
    // tabakayı bekleyen eşzamanlı satışlar havuzu doldurduğunda hepsini zaman aşımına düşürüyordu.
    const discountByPlate = await this.discountPercents([...plateById.keys()]);

    // Kalemlerin sahipliğini stok gerçeğine göre düzelt: müşteriye ait her
    // malzeme konsinye sayılır (bkz. resolveOwnership). Bundan sonraki tüm
    // hesaplar/stok hareketleri `saleItems` üzerinden yürür.
    const { items: saleItems, ownerCustomerId } = await this.resolveOwnership(
      dto,
      plateById,
      manager,
    );

    // Serbest (stoksuz, plakasız) kalemin stockSource'u yoktur → sahip gerektirmez.
    const needsOwner = saleItems.some(
      (i) =>
        !!i.plateId &&
        i.stockSource != null &&
        i.stockSource !== SaleStockSource.BUSINESS,
    );
    if (needsOwner && !ownerCustomerId) {
      throw new BadRequestException(
        'Üçüncü kişi malzemesi satışında malzeme sahibi (ownerCustomerId) zorunludur.',
      );
    }
    if (ownerCustomerId) {
      await this.customersService.findOne(ownerCustomerId);
    }

    if (opts.inTotal && saleItems.some((i) => i.stockSource && i.stockSource !== SaleStockSource.BUSINESS)) {
      throw new BadRequestException(TOTAL_NEEDS_OWN_STOCK);
    }

    // Kalem hesapları (işlem para biriminde).
    const computedItems = saleItems.map((item) =>
      this.computeItem(
        item,
        !!ownerCustomerId,
        item.plateId ? plateById.get(item.plateId) : undefined,
      ),
    );
    // KDV: işletmede kapalıysa `vat` null ve toplam eskisi gibi kalem toplamıdır (docs/MALI.md).
    const vat = await this.fiscal.computeVat(
      dto.vatMode,
      saleItems.map((it, idx) => ({
        amount: computedItems[idx].lineTotal,
        vatRate: it.vatRate,
        withholdingTenths: it.withholdingTenths,
      })),
      0,
      manager,
    );
    // KDV açıkken satış toplamı genel toplamdır (matrah + KDV); cariye yazılan tutar tevkifat düşülmüş hâlidir.
    const saleTotal = vat
      ? vat.grandTotal
      : roundMoney(computedItems.reduce((s, i) => s + i.lineTotal, 0));
    const receivableTotal = vat ? vat.payableTotal : saleTotal;
    const ownerAmount = roundMoney(
      computedItems.reduce((s, i) => s + i.ownerAmount, 0),
    );
    const businessMargin = businessMarginOf(saleTotal, ownerAmount, vat);

    // Baz para çevrimleri.
    const base = this.currencyService.baseCurrency;
    const saleConv = await this.currencyService.convert(
      saleTotal,
      currency,
      base,
      saleDate,
    );
    const baseSaleTotal = saleConv.amount;
    const exchangeRate = saleConv.rate;
    // Alıcının borcuna yazılan baz tutar (tevkifat varsa genel toplamdan küçüktür).
    const baseReceivable =
      receivableTotal === saleTotal
        ? baseSaleTotal
        : (await this.currencyService.convert(receivableTotal, currency, base, saleDate)).amount;
    const baseOwnerAmount =
      ownerAmount > 0
        ? (await this.currencyService.convert(ownerAmount, currency, base, saleDate)).amount
        : 0;

    // Kaynağı verilmemiş plakalı kalem işletme stoğundan düşer (kalem de öyle
    // kaydedilir) → depo gerekir; aksi halde stok düşümü depo olmadan çalışıyordu.
    const needsWarehouse = saleItems.some(
      (i) =>
        (i.plateId && i.stockSource == null) ||
        i.stockSource === SaleStockSource.BUSINESS ||
        i.stockSource === SaleStockSource.CONSIGNMENT_TRACKED,
    );

    const termDays = await this.fiscal.resolveTermDays(dto.paymentTermDays, buyer.paymentTermDays, manager);

    const warehouse = needsWarehouse
      ? dto.warehouseId
        ? await this.warehousesService.findOne(dto.warehouseId, manager)
        : await this.warehousesService.resolveDefault(
            this.defaultWarehouseCode,
            manager,
            saleItems
              .filter(
                (i) =>
                  i.plateId &&
                  i.stockSource !== SaleStockSource.THIRD_PARTY_UNTRACKED &&
                  plateById.get(i.plateId)?.measurementType !== MeasurementType.AREA,
              )
              .map((i) => ({
                plateId: i.plateId!,
                quantity: i.quantity,
                ownerCustomerId: i.stockSource === SaleStockSource.CONSIGNMENT_TRACKED ? ownerCustomerId : null,
              })),
          )
      : null;

    // Stok hareketleri (kaynağa göre) — kalemler oluşturulmadan ÖNCE yapılır ki
    // fiilen düşülen miktar (eksen/adet) kaleme yazılıp tek kayıtla saklanabilsin
    // (satış geri alınınca stok tam iade edilir). Tabaka (AREA) malzemede satılan
    // parçanın boyu kadar kalan ebat düşülür; diğerlerinde adet.
    const movementIds: string[] = [];
    const consumed = saleItems.map(() => ({
      widthMm: null as number | null,
      heightMm: null as number | null,
      quantity: 0,
    }));
    for (let idx = 0; idx < saleItems.length; idx++) {
      const item = saleItems[idx];
      if (!item.plateId) {
        continue; // serbest (stoksuz) kalem → stok hareketi yok
      }
      if (item.stockSource === SaleStockSource.THIRD_PARTY_UNTRACKED) {
        continue; // stok takip edilmiyor
      }
      const owner =
        item.stockSource === SaleStockSource.CONSIGNMENT_TRACKED
          ? ownerCustomerId ?? null
          : null;
      const cut = await this.platesService.consume({
        plateId: item.plateId,
        warehouseId: warehouse!.id,
        quantity: item.quantity,
        // "Tabakanın tamamı kullanıldı": kesilen ebat değil tabakanın tamamı düşer.
        whole: !!item.consumeWhole,
        // Satılan ebada göre giyotin kesim (en/boy) — enlemesine dahil.
        consumedWidthMm: item.widthMm ?? null,
        consumedHeightMm: item.heightMm ?? null,
        ownerCustomerId: owner,
        manager,
        allowNegative: opts.allowNegativeStock ?? false,
        movement: { type: 'sale', refType: 'sale', collectIds: movementIds },
      });
      consumed[idx] = {
        widthMm: cut.widthReducedMm || null,
        heightMm: cut.heightReducedMm || null,
        quantity: cut.widthReducedMm || cut.heightReducedMm ? 0 : item.quantity,
      };
    }

    const items: SaleItem[] = saleItems.map((item, idx) => {
      const plate = item.plateId ? plateById.get(item.plateId) : undefined;
      const adhoc = !item.plateId;
      return manager.create(SaleItem, {
        plateId: item.plateId ?? null,
        // Serbest kalemde ad + fiyatlama birimi saklanır (fiş/ekstre için).
        itemName: adhoc ? item.itemName?.trim() || 'Malzeme' : null,
        // (Plakalı kalemde de kalemde seçilen fiyatlandırma türü saklanır.)
        billingUnit: adhoc
          ? item.billingUnit ?? MeasurementType.PIECE
          : item.billingUnit ?? null,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        // Tabaka satışında satılan ebadı kalemde sakla (fiş/raporda m² göstermek için).
        widthMm: item.widthMm ?? plate?.widthMm ?? null,
        heightMm: item.heightMm ?? plate?.heightMm ?? null,
        lineTotal: computedItems[idx].lineTotal,
        vatRate: vat ? vat.lines[idx].vatRate : null,
        withholdingTenths: vat ? vat.lines[idx].withholdingTenths : 0,
        netAmount: vat ? vat.lines[idx].net : null,
        vatAmount: vat ? vat.lines[idx].vat : null,
        // Serbest kalemin stok kaynağı yoktur; plaka kaleminde verilmezse kendi stok.
        stockSource: adhoc ? null : item.stockSource ?? SaleStockSource.BUSINESS,
        ownerSettlement: item.ownerSettlement ?? null,
        commissionPercent: item.commissionPercent ?? null,
        ownerAmount: computedItems[idx].ownerAmount,
        machineId: item.machineId ?? null,
        // Stok iadesi için fiilen düşülen miktar (yukarıda hesaplandı).
        consumedWidthMm: consumed[idx].widthMm,
        consumedHeightMm: consumed[idx].heightMm,
        consumedQuantity: consumed[idx].quantity,
      });
    });

    const sale = manager.create(Sale, {
      buyerCustomerId: dto.buyerCustomerId,
      ownerCustomerId,
      soldById,
      warehouseId: warehouse?.id,
      saleDate,
      currency,
      exchangeRate,
      saleTotal,
      ownerAmount,
      businessMargin,
      baseSaleTotal,
      baseOwnerAmount,
      inTotal: !!opts.inTotal,
      note: dto.note,
      items: stampLines(items),
      vatMode: vat ? vat.mode : 'none',
      netTotal: vat ? vat.netTotal : 0,
      vatTotal: vat ? vat.vatTotal : 0,
      withholdingTotal: vat ? vat.withholdingTotal : 0,
      paymentTermDays: termDays,
      dueDate: dueDateOf(saleDate, termDays),
      // Numara kilitli sayaçtan, kayıttan hemen önce alınır (kilit en kısa süre tutulur).
      docNo: await this.fiscal.nextDocNo(manager, DOC_KINDS.sale, saleDate),
    });
    // Kredi limiti gelişmiş mali özelliktir: kapalıyken (varsayılan) denetlenmez.
    if (opts.credit && (await this.fiscal.advancedFinance(manager))) {
      await assertCreditLimit(manager, dto.buyerCustomerId, baseReceivable, {
        override: dto.creditOverride,
        canOverride: opts.credit.canOverride,
        totalOf: (b) => this.currencyService.total(b),
      });
    }
    const savedSale = await manager.save(sale);
    await linkMovements(manager, movementIds, 'sale', savedSale.id);

    // Alıcı belgenin kendi biriminde borçlanır (DEBIT): dolarla satış dolar borcudur. Açıklamaya kalem özetini (ürün,
    // miktar/m², birim fiyat) ekle ki cari ekstrede satış detayı görünsün (#4).
    const buyerBalance = opts.inTotal ? balancesOf(buyer)[currency] ?? 0 : await this.accountService.applyDebit(manager, {
      customerId: dto.buyerCustomerId,
      amount: receivableTotal,
      currency,
      sourceType: LedgerSourceType.SALE,
      sourceId: savedSale.id,
      description: this.saleDescription(
        saleItems,
        plateById,
        currency,
        dto.note,
        discountByPlate,
      ),
      occurredAt: saleDate,
    });

    // Üçüncü kişi sahibi alacaklanır (CREDIT, belgenin biriminde) — TÜM konsinye
    // kalemlerin payı toplanarak tek harekette.
    let ownerBalance: number | undefined;
    if (ownerCustomerId && ownerAmount > 0) {
      ownerBalance = await this.accountService.applyCredit(manager, {
        customerId: ownerCustomerId,
        amount: ownerAmount,
        currency,
        sourceType: LedgerSourceType.SALE,
        sourceId: savedSale.id,
        description: `Malzeme satış payı (Satış #${savedSale.id.slice(0, 8)})`,
        occurredAt: saleDate,
      });
    }

    return {
      result: { sale: savedSale, buyerBalance, ownerBalance },
      event: {
        saleId: savedSale.id,
        buyerCustomerId: dto.buyerCustomerId,
        ownerCustomerId,
        baseSaleTotal,
        baseOwnerAmount,
        businessMargin: roundMoney(businessMargin * exchangeRate),
      },
    };
  }

  /**
   * Kalemlerin sahipliğini STOK GERÇEĞİNE göre belirler.
   *
   * Arayüz, bir kalemi yalnızca kullanıcı "müşteri malzemesi" kaynağını elle
   * seçtiğinde konsinye olarak işaretliyordu; aynı müşterinin diğer malzemeleri
   * karışık listeden seçildiğinde kalem "işletme stoğu" olarak gidiyor ve
   * sahibinin carisine YANSIMIYORDU. Sonuç: birden çok malzemesi satılan
   * müşterinin bakiyesinden yalnızca tek kalemin tutarı düşüyordu.
   *
   * Burada her plakalı kalem için stok seviyelerindeki gerçek sahip bulunur;
   * malzeme bir müşteriye aitse (ve işletmenin o kalemde stoğu yoksa) kalem
   * konsinye kabul edilir. Böylece satılan HER malzeme sahibinin hesabına
   * geçer. Yöntem verilmemişse komisyon %0 uygulanır → satış tutarının tamamı
   * sahibin borcundan düşer.
   *
   * Dönen `ownerCustomerId`, kalemlerden tespit edilen (ya da istekte gelen)
   * tek sahiptir; satış modeli tek sahip taşıdığından farklı müşterilere ait
   * malzemeler aynı satışta birleştirilemez.
   */
  private async resolveOwnership(
    dto: CreateSaleDto,
    plateById: Map<string, MaterialPlate>,
    manager: EntityManager,
  ): Promise<{ items: SaleItemDto[]; ownerCustomerId?: string }> {
    const ownersByPlate = await this.platesService.consignmentOwners(
      [...plateById.keys()],
      manager,
    );

    // Kalemin (varsa) tek konsinye sahibi: işletmenin de stoğu varsa ya da
    // birden çok müşteriye aitse belirsizdir → elle işaretlemeye bırakılır.
    const ownerOf = (plateId: string): string | undefined => {
      if (Number(plateById.get(plateId)?.quantityInStock ?? 0) > 0) {
        return undefined;
      }
      const owners = ownersByPlate.get(plateId) ?? [];
      return owners.length === 1 ? owners[0] : undefined;
    };

    const detected = new Set<string>();
    let stays = false; // istekteki sahibin malı olarak kalan kalem var mı
    let anyMoved = false; // devredildiği için sahibi değişen kalem var mı
    const items = dto.items.map((item) => {
      if (!item.plateId) return item;
      const owner = ownerOf(item.plateId);
      const marked =
        item.stockSource != null &&
        item.stockSource !== SaleStockSource.BUSINESS;
      if (marked) {
        // Elle işaretlenmiş kalem: sahibi istekten (dto) gelir. Teklif yazıldıktan sonra mal işletmeye ya da başka
        // müşteriye devredildiyse (sahibinde hiç kalmadı, yenisinde var) satış yeni sahibinindir.
        const holders = ownersByPlate.get(item.plateId) ?? [];
        const moved = item.stockSource === SaleStockSource.CONSIGNMENT_TRACKED && !!dto.ownerCustomerId && !holders.includes(dto.ownerCustomerId);
        if (moved && owner) {
          anyMoved = true;
          detected.add(owner);
          return item;
        }
        if (moved && Number(plateById.get(item.plateId)?.quantityInStock ?? 0) > 0) {
          anyMoved = true;
          return { ...item, stockSource: SaleStockSource.BUSINESS, ownerSettlement: undefined, ownerAmount: undefined, commissionPercent: undefined };
        }
        stays = true;
        return item;
      }
      if (!owner) return item;
      detected.add(owner);
      return {
        ...item,
        stockSource: SaleStockSource.CONSIGNMENT_TRACKED,
        ownerSettlement:
          item.ownerSettlement ?? OwnerSettlementType.COMMISSION_PERCENT,
        commissionPercent: item.commissionPercent ?? 0,
      };
    });

    if (detected.size > 1) {
      throw new BadRequestException(
        'Bir satışta yalnızca tek malzeme sahibi olabilir; farklı müşterilere ait malzemeleri ayrı satışlarda kaydedin.',
      );
    }
    const [detectedOwner] = detected;
    // İstekteki sahibin bütün kalemleri devredildiyse satışın sahibi artık o değildir.
    const requestedOwner = stays || !anyMoved ? dto.ownerCustomerId : undefined;
    if (
      detectedOwner &&
      requestedOwner &&
      detectedOwner !== requestedOwner
    ) {
      throw new BadRequestException(
        'Satıştaki malzemeler farklı müşterilere ait; her sahibin malzemesini ayrı satışta kaydedin.',
      );
    }

    return { items, ownerCustomerId: requestedOwner ?? detectedOwner };
  }

  /**
   * #2 Bir satışı geri alır (teklif silinirken çağrılır):
   *  - STOK İADE EDİLİR: her kalem, tüketildiği biçimde (tabaka ekseni / adet-metre)
   *    ve tüketildiği sahibe (işletme / konsinye müşterisi) stoğa geri eklenir.
   *    Takipsiz üçüncü kişi malzemesi ve serbest (stoksuz) kalemlerde stok hareketi
   *    yoktur → iadede de atlanır.
   *  - alıcı borcu (DEBIT) ve sahip payı (CREDIT) defter hareketlerini kaldırır,
   *  - satışı fiziksel siler (kalemler CASCADE).
   * Bakiyeyi YENİDEN HESAPLAMAZ — etkilenen müşteri id'lerini döner; çağıran toplu
   * halde recomputeBalances çağırmalıdır.
   */
  async reverseSale(manager: EntityManager, saleId: string): Promise<string[]> {
    const sale = await manager.findOne(Sale, {
      where: { id: saleId },
      withDeleted: true,
    });
    if (!sale) return [];

    // Stoğu iade et (satışı silmeden önce — kalemler hâlâ elimizde).
    for (const it of sale.items ?? []) {
      if (!it.plateId) continue; // serbest (stoksuz) kalem
      if (it.stockSource === SaleStockSource.THIRD_PARTY_UNTRACKED) continue;
      const owner =
        it.stockSource === SaleStockSource.CONSIGNMENT_TRACKED
          ? sale.ownerCustomerId ?? null
          : null;
      const cw = Number(it.consumedWidthMm) || 0;
      const ch = Number(it.consumedHeightMm) || 0;
      const plate = await manager.findOne(MaterialPlate, {
        where: { id: it.plateId },
        withDeleted: true,
      });
      if (plate?.measurementType === MeasurementType.AREA) {
        // Tabaka: izlenen düşülen ekseni geri ekle. Eski (izlenmemiş) satışlarda
        // en iyi tahminle satılan boyu geri ekle (tam-en yatay şerit varsayımı).
        if (cw > 0 || ch > 0) {
          await this.platesService.restoreSheet(it.plateId, cw, ch, manager, {
            warehouseId: sale.warehouseId,
            ownerCustomerId: owner,
          }, { type: 'return', refType: 'sale', refId: sale.id, note: 'Satış iptali' });
        } else if (Number(it.consumedQuantity) > 0) {
          // İzlenen satışta ebat düşmediyse (tabaka aynı teklifin önceki satırında tükenmişti)
          // iade edilecek bir şey yoktur; eklenirse tabaka gerçek boyunun iki katına çıkardı.
          continue;
        } else {
          await this.platesService.restoreSheet(
            it.plateId,
            0,
            Number(it.heightMm) || 0,
            manager,
            { warehouseId: sale.warehouseId, ownerCustomerId: owner },
            { type: 'return', refType: 'sale', refId: sale.id, note: 'Satış iptali' },
          );
        }
      } else if (sale.warehouseId) {
        // Adet/metre: fiilen düşülen miktarı sahibine geri ekle (şerit sınırsız
        // olduğundan negatif bakiye de düzeltilir → allowNegative).
        const refund = Number(it.consumedQuantity) || Number(it.quantity);
        if (refund > 0) {
          await this.platesService.adjustStock(
            it.plateId,
            sale.warehouseId,
            refund,
            owner,
            manager,
            true,
            { type: 'return', refType: 'sale', refId: sale.id, note: 'Satış iptali' },
          );
        }
      }
    }

    await this.accountService.removeBySource(
      manager,
      LedgerSourceType.SALE,
      sale.id,
    );
    const affected = new Set<string>();
    if (sale.buyerCustomerId) affected.add(sale.buyerCustomerId);
    if (sale.ownerCustomerId) affected.add(sale.ownerCustomerId);

    await manager.delete(Sale, { id: sale.id });
    return Array.from(affected);
  }

  async findAll(query: QuerySaleDto): Promise<PaginatedResult<Sale>> {
    const where: FindOptionsWhere<Sale> = {};
    if (query.buyerCustomerId) where.buyerCustomerId = query.buyerCustomerId;
    if (query.ownerCustomerId) where.ownerCustomerId = query.ownerCustomerId;
    // `to` gün sonunu kapsasın — aksi halde BUGÜN yapılan satışlar (saat >
    // 00:00) aralık dışında kalıp geçmiş listesinde görünmüyordu.
    // Yalnız biri verildiyse o yandan süzülür (alım ve tahsilat listesi gibi).
    const from = query.from ? filterFrom(query.from) : null;
    const to = query.to ? filterTo(query.to) : null;
    if (from && to) where.saleDate = Between(from, to);
    else if (from) where.saleDate = MoreThanOrEqual(from);
    else if (to) where.saleDate = LessThanOrEqual(to);
    const [items, total] = await this.salesRepo.findAndCount({
      where,
      // Aynı tarihli satışlar sayfalar arasında kaymasın.
      order: { saleDate: 'DESC', id: 'DESC' },
      skip: query.skip,
      take: query.limit,
      // Liste alıcı adını ve kalemleri (plaka adı + ölçü birimi) gösterir;
      // satıcı ve malzemenin marka/renk kataloğu yüklenmez (adı türünden üretilir). Fiş/PDF tam
      // kaydı findOne ile alır.
      relations: { buyerCustomer: true, items: { plate: { template: { category: true, defaultSize: true } } } },
      loadEagerRelations: false,
      withDeleted: true, // tükenmiş plakaların adı satış listesinde görünsün
    });
    await this.attachInterShop(items);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  /**
   * Dükkânlar arası satış işaretleri:
   *  - satış başka bir dükkâna yapıldıysa `shopTransfer` (belge no, alan dükkân),
   *  - kalemin malzemesi başka dükkândan alındıysa kaleme `origin` (satan dükkân).
   * Böylece başka dükkândan alınıp müşteriye satılan malzeme listede belli olur.
   */
  private async attachInterShop(sales: Sale[]): Promise<void> {
    if (!sales.length) return;
    const plateIds = [
      ...new Set(sales.flatMap((s) => (s.items ?? []).map((i) => i.plateId).filter(Boolean))),
    ] as string[];
    const [outgoing, origins]: [
      { sale_id: string; id: string; transfer_no: string; to_shop: string }[],
      { plate_id: string; transfer_no: string; from_shop: string }[],
    ] = await Promise.all([
      this.dataSource.query(
        `SELECT t.sale_id, t.id, t.transfer_no, s.name AS to_shop
           FROM shop_transfers t JOIN shops s ON s.id = t.to_shop_id
          WHERE t.sale_id = ANY($1) AND t.status = 'completed' AND t.deleted_at IS NULL`,
        [sales.map((s) => s.id)],
      ),
      plateIds.length
        ? this.dataSource.query(
            `SELECT i.target_plate_id AS plate_id, t.transfer_no, s.name AS from_shop
               FROM shop_transfer_items i
               JOIN shop_transfers t ON t.id = i.transfer_id AND t.status = 'completed'
                                    AND t.deleted_at IS NULL
               JOIN shops s ON s.id = t.from_shop_id
              WHERE i.target_plate_id = ANY($1) AND i.deleted_at IS NULL`,
            [plateIds],
          )
        : Promise.resolve([]),
    ]);
    const outBySale = new Map(outgoing.map((r) => [r.sale_id, r]));
    const originByPlate = new Map(origins.map((r) => [r.plate_id, r]));
    for (const sale of sales) {
      const out = outBySale.get(sale.id);
      if (out) {
        (sale as Sale & { shopTransfer?: unknown }).shopTransfer = {
          id: out.id,
          transferNo: out.transfer_no,
          toShopName: out.to_shop,
        };
      }
      for (const item of sale.items ?? []) {
        const o = item.plateId ? originByPlate.get(item.plateId) : undefined;
        if (o) {
          (item as SaleItem & { origin?: unknown }).origin = {
            transferNo: o.transfer_no,
            fromShopName: o.from_shop,
          };
        }
      }
    }
  }

  /**
   * Aralıktaki satışların özeti (adet, ciro, işletme kârı) — listedeki ilk
   * sayfayla sınırlı kalmadan sunucuda toplanır. Tarih kuralı findAll ile
   * aynıdır (`to` gün sonunu kapsar).
   */
  async summary(query: {
    from?: string;
    to?: string;
    buyerCustomerId?: string;
  }): Promise<{ count: number; saleTotal: number; businessMargin: number }> {
    const qb = this.salesRepo
      .createQueryBuilder('s')
      .select('COUNT(*)', 'count')
      .addSelect('COALESCE(SUM(s.base_sale_total), 0)', 'saleTotal')
      .addSelect(`COALESCE(SUM(${netSaleSql('s')} - ${netOwnerSql('s')}), 0)`, 'businessMargin');
    if (query.buyerCustomerId) {
      qb.andWhere('s.buyer_customer_id = :buyer', { buyer: query.buyerCustomerId });
    }
    if (query.from) qb.andWhere('s.sale_date >= :from', { from: filterFrom(query.from) });
    if (query.to) qb.andWhere('s.sale_date <= :to', { to: filterTo(query.to) });
    const row = await qb.getRawOne<{
      count: string;
      saleTotal: string;
      businessMargin: string;
    }>();
    return {
      count: Number(row?.count ?? 0),
      saleTotal: roundMoney(Number(row?.saleTotal ?? 0)),
      businessMargin: roundMoney(Number(row?.businessMargin ?? 0)),
    };
  }

  async findOne(id: string): Promise<Sale> {
    const sale = await this.salesRepo.findOne({
      where: { id },
      withDeleted: true, // tükenmiş plakaların adı fatura/fişte görünsün
    });
    if (!sale) {
      throw new NotFoundException('Satış kaydı bulunamadı.');
    }
    return sale;
  }

  /**
   * Bir kalemin satır toplamını ve (varsa) sahip payını hesaplar. Tabaka (AREA)
   * malzemede birim fiyat m² başına uygulanır: satır = (en×boy×adet m²) × birim fiyat.
   * Böylece 1.000 TL/m²'den 1,5 m² satışta satır 1.500 TL olur (1.000 değil).
   */
  private computeItem(
    item: SaleItemDto,
    hasOwner: boolean,
    plate?: MaterialPlate,
  ): { lineTotal: number; ownerAmount: number } {
    const lineTotal = this.lineTotalFor(item, plate);

    // Serbest (stoksuz) kalem: sahip payı yok, tümü işletme geliri.
    if (!item.plateId) {
      return { lineTotal, ownerAmount: 0 };
    }

    if (
      item.stockSource == null ||
      item.stockSource === SaleStockSource.BUSINESS
    ) {
      return { lineTotal, ownerAmount: 0 };
    }

    if (!hasOwner) {
      throw new BadRequestException(
        'Üçüncü kişi malzemesi kaleminde malzeme sahibi belirtilmelidir.',
      );
    }
    if (!item.ownerSettlement) {
      throw new BadRequestException(
        'Üçüncü kişi malzemesi kaleminde sahip payı yöntemi (ownerSettlement) zorunludur.',
      );
    }

    if (item.ownerSettlement === OwnerSettlementType.MANUAL_AMOUNT) {
      if (item.ownerAmount == null) {
        throw new BadRequestException(
          'manual_amount yönteminde sahibe verilecek tutar (ownerAmount) zorunludur.',
        );
      }
      return { lineTotal, ownerAmount: ownerShareManual(item.ownerAmount) };
    }

    // COMMISSION_PERCENT: işletme komisyonu düşülür, kalanı sahibe.
    if (item.commissionPercent == null) {
      throw new BadRequestException(
        'commission_percent yönteminde komisyon yüzdesi (commissionPercent) zorunludur.',
      );
    }
    return {
      lineTotal,
      ownerAmount: ownerShareCommission(lineTotal, item.commissionPercent),
    };
  }

  /**
   * Cari ekstre için satış açıklaması: her kalemde ürün adı, miktar (m²/adet) ve
   * birim fiyat. Örn. "Satış: Pleksi 1,5 m² × 1.000 TRY/m²".
   */
  /**
   * Satılan malzemelerin malzemeci fiyatına göre indirim yüzdeleri.
   * Fiyat bilgisi yoksa (perakende fiyat ya da tedarikçi fiyatı girilmemiş)
   * o kalem için null döner ve açıklamaya bir şey eklenmez.
   */
  private async discountPercents(
    plateIds: string[],
  ): Promise<Map<string, number | null>> {
    const map = new Map<string, number | null>();
    if (!plateIds.length) return map;
    try {
      const pricing = await this.pricingService.forPlates(plateIds);
      for (const [plateId, row] of Object.entries(pricing)) {
        map.set(plateId, row.discountPercent);
      }
    } catch {
      // Fiyatlandırma okunamazsa satış yine de kaydedilir (bilgi amaçlıdır).
    }
    return map;
  }

  saleDescription(
    items: SaleItemDto[],
    plateById: Map<string, MaterialPlate>,
    currency: string,
    note?: string,
    discountByPlate?: Map<string, number | null>,
  ): string {
    const fmt = new Intl.NumberFormat('tr-TR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
    const unitFmt = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 4 }); // birim fiyat kuruşun altında olabilir (0,125)
    const parts = items.map((item) => {
      const plate = item.plateId ? plateById.get(item.plateId) : undefined;
      // Piyasadan ucuza satıldıysa oranı kaleme iliştir.
      const discount = item.plateId ? discountByPlate?.get(item.plateId) : null;
      const saving = discount ? ` · piyasadan %${discount} uygun` : '';
      // Ad KULLANILAN ebatla (150×300 tabakanın 150×120'si satıldıysa 150×120).
      const baseName = plate
        ? lineMaterialName({ plate, widthMm: item.widthMm ?? plate.widthMm, heightMm: item.heightMm ?? plate.heightMm, billingUnit: item.billingUnit })
        : item.itemName?.trim() || 'Malzeme';
      // Malzeme TÜRÜ (Pleksi/Kompozit…) ekstrede görünsün.
      const type = plate?.template?.category?.name?.trim();
      // (Kalemin adı zaten türle başlar; basit katalog kipinde adın kendisi türdür: iki kez yazılmaz.)
      const name = type && !baseName.startsWith(type) ? `${type} ${baseName}` : baseName;
      // Kalemde seçilen fiyatlandırma türü önce gelir (tabaka adetle de satılabilir).
      const unit =
        item.billingUnit ?? plate?.measurementType ?? MeasurementType.PIECE;
      const widthMm = item.widthMm ?? plate?.widthMm ?? null;
      const heightMm = item.heightMm ?? plate?.heightMm ?? null;
      const billed = item.billedMeasure != null ? Number(item.billedMeasure) : null;
      if (billed != null) {
        const u = unit === MeasurementType.AREA ? 'm²' : unit === MeasurementType.LENGTH ? 'm' : 'adet';
        const noteText = item.description?.trim() ? ` — ${item.description.trim()}` : '';
        return `${name} ${fmt.format(billed)} ${u} (asgari) × ${unitFmt.format(item.unitPrice)} ${currency}${u === 'adet' ? '' : `/${u}`}${saving}${noteText}`;
      }
      // Kalem notu (varsa) açıklamaya eklenir → cari ekstrede görünür.
      const note = item.description?.trim() ? ` — ${item.description.trim()}` : '';
      if (unit === MeasurementType.AREA && widthMm && heightMm) {
        const m2 = totalAreaM2(Number(widthMm), Number(heightMm), item.quantity);
        return `${name} ${fmt.format(m2)} m² × ${unitFmt.format(item.unitPrice)} ${currency}/m²${saving}${note}`;
      }
      // Şerit/rulo (LENGTH) satışında miktar metredir — "adet" değil.
      if (unit === MeasurementType.LENGTH) {
        return `${name} ${fmt.format(item.quantity)} m × ${unitFmt.format(item.unitPrice)} ${currency}/m${saving}${note}`;
      }
      return `${name} ${fmt.format(item.quantity)} adet × ${unitFmt.format(item.unitPrice)} ${currency}${saving}${note}`;
    });
    const head = note?.trim() ? `Satış (${note.trim()}): ` : 'Satış: ';
    return `${head}${parts.join('; ')}`;
  }

  /**
   * Satır toplamı: tabaka (AREA) malzemede birim fiyat m² başına uygulanır;
   * diğerlerinde (adet/metre/kg) doğrudan adet ile çarpılır. Satılan ebat kalemde
   * verilmemişse plakanın (kalan) ebadı kullanılır. m² için ebat yoksa adet bazına
   * güvenli geri dönüş yapılır.
   */
  private lineTotalFor(item: SaleItemDto, plate?: MaterialPlate): number {
    // Asgari fiyatlandırma: faturalanan ölçü verildiyse tutar onun üzerinden.
    if (item.billedMeasure != null) {
      return roundMoney(Number(item.billedMeasure) * item.unitPrice);
    }
    // Kalemde seçilen fiyatlandırma türü önce; yoksa plakanın ölçüm tipi.
    const unit =
      item.billingUnit ?? plate?.measurementType ?? MeasurementType.PIECE;
    const widthMm = item.widthMm ?? plate?.widthMm ?? null;
    const heightMm = item.heightMm ?? plate?.heightMm ?? null;
    if (unit === MeasurementType.AREA && widthMm && heightMm) {
      const m2 = totalAreaM2(Number(widthMm), Number(heightMm), item.quantity);
      return roundMoney(m2 * item.unitPrice);
    }
    return roundMoney(item.quantity * item.unitPrice);
  }
}
