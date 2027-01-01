import { Warehouse } from '../../warehouses/entities/warehouse.entity';
import { atMost } from '../../../common/utils/in-order';
import { stockTransaction } from '../../../common/shop/stock-transaction';
import { Customer } from '../../customers/entities/customer.entity';
import { MaterialPlate } from '../../materials/entities/material-plate.entity';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import {
  MATERIAL_MEASUREMENT_TYPES,
  MeasurementType,
} from '../../../common/enums/measurement-type.enum';
import {
  QuoteLineKind,
  QuoteStatus,
} from '../../../common/enums/quote-status.enum';
import { isOwnersLine, lineStockSource, SaleStockSource } from '../../../common/enums/sale-source.enum';
import { ProcessingStatus } from '../../../common/enums/processing-status.enum';
import {
  buildPaginatedResult,
  PaginatedResult,
} from '../../../common/dto/paginated-result';
import { round, roundMoney } from '../../../common/utils/area.util';
import { filterFrom, filterTo, trDay } from '../../../common/utils/tr-day.util';
import { lineTotalOf } from '../../sales/sale-calc.util';
import { FiscalService, dueDateOf } from '../../fiscal/fiscal.service';
import { allocateDocNo, DOC_KINDS } from '../../fiscal/doc-number';
import {
  billedMinutes,
  computeQuantityValue,
  minimumMeasure,
  minimumSkipped,
  type MeasureMinimums,
} from '../../processing/processing-calc.util';
import { PlatesService } from '../../materials/services/plates.service';
import { PlateIntakeService } from '../../materials/services/plate-intake.service';
import { CurrencyService } from '../../currency/currency.service';
import { CustomersService } from '../../customers/services/customers.service';
import { CustomerAccountService } from '../../customers/services/customer-account.service';
import { assertUntrackedOwner } from '../untracked-owner';
import { SalesService, TOTAL_NEEDS_OWN_STOCK } from '../../sales/sales.service';
import { ProcessingService } from '../../processing/services/processing.service';
import { SettingsService } from '../../settings/settings.service';
import { LimitsService } from '../../licensing/limits.service';
import { CreateSaleDto } from '../../sales/dto/create-sale.dto';
import { CreateProcessingJobDto } from '../../processing/dto/create-processing-job.dto';
import { Quote } from '../entities/quote.entity';
import { QuoteItem } from '../entities/quote-item.entity';
import { QuoteAnswer, QuoteVersion } from '../entities/quote-version.entity';
import { assertSeenItem } from '../quote-revision';
import { keepVersion, snapshotQuote } from '../quote-version';
import { CreateQuoteDto, QuoteItemDto } from '../dto/create-quote.dto';
import { QuoteMachineDto } from '../dto/quote-machine.dto';
import { matchQuoteRecords } from '../quote-machine.util';
import { Machine } from '../../processing/entities/machine.entity';
import { ProcessingJob } from '../../processing/entities/processing-job.entity';
import { SaleItem } from '../../sales/entities/sale-item.entity';
import { BatchPlateItemDto } from '../../materials/dto/batch-create-plates.dto';
import { PriceStrategiesService } from '../../price-strategies/price-strategies.service';
import { StoredStrategy, strategyView } from '../../price-strategies/stored-strategy';
import { ServiceCatalogService } from '../../service-catalog/service-catalog.service';
import { bestBundle, bundleLabel, discountedLines, shareDiscount } from '../../service-catalog/service-catalog.util';
import { QueryQuoteDto } from '../dto/query-quote.dto';
import { foldedWords, sqlFold } from '../../../common/utils/search.util';
import { hasTiedLines, stampLines } from '../../../common/utils/line-order';
import { ShopContext } from '../../../common/shop/shop-context';
import { writeChanged } from '../../../common/utils/update-columns.util';
import { StockLevel } from '../../materials/entities/stock-level.entity';
import { materialOwner, topLevelOwners } from '../../corel/corel-naming.util';
import { pricedMeasure } from '../quote-measure';
import { lineMaterialName } from '../../materials/line-name';

import { PlateCostService } from '../../materials/services/plate-cost.service';
import { saleMeasure } from '../../reports/services/profit-analysis.service';
import { LedgerSourceType } from '../../../common/enums/ledger-source-type.enum';
import { settleQuoteTotal, splitTotal, totalVat } from '../quote-total';
import { appendAnswer, assertNotReplaced, assertReplaceable, closeReplaced, nextReplacementNo, NO_DECISION, NO_REPLY, REPLACED, replyLog, revisionPending } from '../quote-reply';

export interface QuoteConversionResult {
  quote: Quote;
  saleId?: string;
  processingJobIds: string[];
}

/** Kaydederken tek adımda ilerletilen teklifin döndürdüğü ek bilgi. */
export type QuoteWithConversion = Quote & {
  conversion?: { saleId?: string; processingJobIds: string[]; completed: boolean };
};

/** Kalem tarihi (yoksa teklif tarihi) → ISO gün/zaman; ikisi de yoksa undefined. */
function lineDateIso(
  itemDate?: Date | string | null,
  quoteDate?: Date | string | null,
): string | undefined {
  const d = itemDate ?? quoteDate;
  return d ? new Date(d).toISOString() : undefined;
}

/** Müşterinin (bağlantı ya da panel) yanıtı: kilit altında çalışan denetim ve teklife yazılacak yanıt. */
export interface CustomerAnswer {
  guard: () => Promise<void>;
  record?: Pick<Quote, 'customerDecision' | 'customerDecisionNote' | 'customerDecidedAt'>;
  /** Teklif geçmişine yazılacak yanıt. */
  log: QuoteAnswer;
}

@Injectable()
export class QuotesService {
  private readonly defaultCurrency: string;

  constructor(
    @InjectRepository(Quote)
    private readonly quotesRepo: Repository<Quote>,
    @InjectRepository(QuoteItem)
    private readonly itemsRepo: Repository<QuoteItem>,
    private readonly platesService: PlatesService,
    private readonly plateIntake: PlateIntakeService,
    private readonly currencyService: CurrencyService,
    private readonly customersService: CustomersService,
    private readonly accountService: CustomerAccountService,
    private readonly salesService: SalesService,
    private readonly processingService: ProcessingService,
    private readonly settings: SettingsService,
    private readonly services: ServiceCatalogService,
    private readonly eventEmitter: EventEmitter2,
    private readonly dataSource: DataSource,
    private readonly fiscal: FiscalService,
    configService: ConfigService,
    private readonly limits: LimitsService,
    private readonly strategies: PriceStrategiesService,
    private readonly plateCosts: PlateCostService,
  ) {
    this.defaultCurrency =
      configService.get<string>('business.defaultCurrency') ?? 'TRY';
  }

  /**
   * Bir teklifin durumunu değiştiren işlemler (kabul, dönüştürme, düzenleme, silme) sırayla çalışır: aynı teklif iki
   * kez birden dönüştürülürse (çift tıklama, çevrimdışı kuyruğun yeniden göndermesi, iki kişi) iki satış açılıyor,
   * stok ve cari iki kez düşüyordu. Kilit veritabanının danışma kilididir (PM2 kümesindeki süreçler arasında da
   * geçerli); beklemez: teklif başka bir işlemdeyse 409 döner.
   * Kilit bir bağlantı tutar, iş ayrıca bağlantı ister: aynı anda çok teklif işlenirse kilitler havuzu tüketip herkesi
   * bekletiyordu. Bu yüzden havuzun en çok dörtte biri kilit tutar.
   */
  withQuoteLock<T>(id: string, fn: () => Promise<T>): Promise<T> {
    const pool = Number(this.dataSource.options?.poolSize) || 20;
    return atMost('quote-lock', Math.max(1, Math.floor(pool / 4)), () => this.lockedQuote(id, fn));
  }

  private async lockedQuote<T>(id: string, fn: () => Promise<T>): Promise<T> {
    const runner = this.dataSource.createQueryRunner();
    await runner.connect();
    const key = `quote:${id}`;
    try {
      const [{ locked }] = await runner.query(`SELECT pg_try_advisory_lock(hashtext($1)) AS locked`, [key]);
      if (!locked) {
        throw new ConflictException(
          'Bu teklif şu an başka bir işlemde (ör. ikinci kez dönüştürülüyor). Birkaç saniye sonra yenileyin.',
        );
      }
      try {
        return await fn();
      } finally {
        await runner.query(`SELECT pg_advisory_unlock(hashtext($1))`, [key]);
      }
    } finally {
      await runner.release();
    }
  }

  /**
   * Teklif oluşturur (yalnızca hesap; cari/stok hareketi yok). `finalize`
   * verilmişse (geriye dönük giriş) aynı çağrıda kabul edilip satış/işlemeye
   * dönüştürülür ve istenirse tamamlanmış yapılır.
   */
  async create(dto: CreateQuoteDto, userId?: string): Promise<QuoteWithConversion> {
    // (yeni malzeme stoğa burada DEĞİL, teklif kabul edilince girer: materializePending)
    if (dto.replacesId) return this.finalizeIfAsked(await this.createReplacement(dto.replacesId, dto), dto, userId);
    const built = await this.buildQuoteData(dto);
    // Numara sayacı kayıtla AYNI transaction'dadır: eşzamanlı iki teklif aynı numarayı alamaz.
    const saved = await this.dataSource.transaction(async (manager) => {
      // Bekleyen teklif limiti (ana dükkân kilitlenir; numara sayacından önce, ret numara harcamasın).
      await this.limits.assertCanAdd(ShopContext.requireShopId(), 'quote', 1, manager);
      const quote = manager.create(Quote, {
        ...built.fields,
        quoteNo: await allocateDocNo(manager, DOC_KINDS.quote, built.fields.quoteDate ?? undefined),
        status: QuoteStatus.DRAFT,
        items: built.items,
      });
      return manager.save(quote);
    });
    return this.finalizeIfAsked(saved, dto, userId);
  }

  /**
   * Müşterinin değişiklik istediği teklifin yerine yeni teklif: numarası "eski/2". Eskisi yenisi gönderilene kadar
   * yürürlükte kalır (closeReplaced).
   */
  private createReplacement(oldId: string, dto: CreateQuoteDto): Promise<Quote> {
    return this.withQuoteLock(oldId, async () => {
      const old = await this.findOne(oldId);
      if (!revisionPending(old)) throw new ConflictException('Yanıt bekleyen değişiklik isteği yok. Sayfayı yenileyin.');
      if (old.replacedById) throw new ConflictException(`Bu teklifin yerine ${old.replacedByNo ?? 'yeni teklif'} zaten hazırlandı.`);
      if (dto.buyerCustomerId !== old.buyerCustomerId) {
        throw new BadRequestException('Yerine verilen teklif aynı müşteriye olmalıdır.');
      }
      const built = await this.buildQuoteData(dto);
      return this.dataSource.transaction(async (manager) => {
        await this.limits.assertCanAdd(ShopContext.requireShopId(), 'quote', 1, manager);
        const quote = await manager.save(
          manager.create(Quote, {
            ...built.fields,
            quoteNo: await nextReplacementNo(manager, old.quoteNo),
            status: QuoteStatus.DRAFT,
            items: built.items,
            replacesId: old.id,
            revisionReply: 'new_quote',
            revisionReplyNote: dto.replyNote?.trim() || null,
            revisionRepliedAt: ShopContext.now(),
          }),
        );
        await manager.update(Quote, old.id, { replacedById: quote.id });
        quote.replacesNo = old.quoteNo;
        return quote;
      });
    });
  }

  /** Yeni teklif gönderilmeden önce: eskisi bu arada onaylandıysa durdurur. */
  async assertCanReplace(quote: Pick<Quote, 'replacesId'>): Promise<void> {
    if (!quote.replacesId) return;
    assertReplaceable(await this.quotesRepo.findOne({ where: { id: quote.replacesId }, loadEagerRelations: false }));
  }

  /** Yeni teklif gönderildi: eskisinin yerine geçer. Eski teklifin kilidini alır; yeni teklifin kilidi içindeyken çağrılmaz. */
  async takeOver(id: string): Promise<void> {
    const q = await this.quotesRepo.findOne({ where: { id }, loadEagerRelations: false });
    if (!q?.replacesId) return;
    const oldId = q.replacesId;
    await this.withQuoteLock(oldId, () => this.dataSource.transaction((manager) => closeReplaced(manager, oldId, q)));
  }

  /** Değişiklik isteğini reddeder: teklif bu haliyle geçerli kalır, müşteri nedeni bağlantıda görür ve yine onaylayabilir. */
  rejectRevision(id: string, note: string): Promise<Quote> {
    return this.withQuoteLock(id, async () => {
      const quote = await this.findOne(id);
      if (!revisionPending(quote)) throw new ConflictException('Yanıt bekleyen değişiklik isteği yok. Sayfayı yenileyin.');
      if (quote.replacedById) throw new ConflictException(`Bu teklifin yerine ${quote.replacedByNo ?? 'yeni teklif'} hazırlandı; önce onu silin.`);
      await this.dataSource.transaction(async (manager) => {
        await manager.update(Quote, id, {
          ...NO_DECISION,
          revisionReply: 'rejected',
          revisionReplyNote: note.trim(),
          revisionRepliedAt: ShopContext.now(),
        });
        await appendAnswer(manager, id, replyLog('reply_rejected', note));
      });
      return this.findOne(id);
    });
  }

  /** Teklifi tümüyle yeniden yazar (DRAFT/SENT/REJECTED iken). */
  async update(
    id: string,
    dto: CreateQuoteDto,
    userId?: string,
  ): Promise<QuoteWithConversion> {
    const saved = await this.withQuoteLock(id, async () => {
      const quote = await this.findOne(id);
      if (
        quote.status === QuoteStatus.CONVERTED ||
        quote.status === QuoteStatus.ACCEPTED
      ) {
        throw new BadRequestException(
          'Kabul edilmiş veya dönüştürülmüş teklif düzenlenemez.',
        );
      }
      assertNotReplaced(quote);
      assertSeenItem(quote, dto.seenItemId);
      const accepting = !!dto.acceptRevision && revisionPending(quote);
      const built = await this.buildQuoteData(dto, quote.items);
      const before = snapshotQuote(quote);
      return this.dataSource.transaction(async (manager) => {
        await manager.delete(QuoteItem, { quoteId: quote.id });
        // (yanıt, isteğin verildiği hâlin geçmişinde kalsın: keepVersion'dan önce)
        if (accepting) await appendAnswer(manager, id, replyLog('reply_accepted'));
        // Düzenlenen teklif müşteriye yeniden yanıtlanabilir (önceki online yanıt sıfırlanır).
        const edit = {
          ...built.fields,
          // Eager yüklenen eski müşteri nesnesi kalırsa kayıtta buyer_customer_id'yi ezer: değiştirilen müşteri
          // sessizce yok sayılıyordu.
          buyerCustomer: built.buyer,
          items: built.items,
          ...NO_DECISION,
          // Yeni verilen ya da isteği kabul edilmiş teklif sonra yine düzenlenirse yanıtı durur; ret yazısı eskir.
          ...(accepting
            ? { revisionReply: 'accepted', revisionReplyNote: null, revisionRepliedAt: ShopContext.now() }
            : revisionPending(quote) || quote.revisionReply === 'rejected'
              ? NO_REPLY
              : {}),
        };
        // Yalnız düzenlenen alanlar gider: okunan teklif bütünüyle kaydedilince bu sırada yazılan paylaşma,
        // hatırlatma, müşterinin görmesi ve yanıtı eski hâline dönüyordu (müşteriye giden bağlantı taslağa düşüyordu).
        const row = await manager.save(Object.assign(new Quote(), edit, { id: quote.id }));
        await keepVersion(manager, id, before, userId);
        return Object.assign(quote, row);
      });
    });
    return this.finalizeIfAsked(saved, dto, userId);
  }

  /**
   * Geriye dönük giriş kolaylığı: teklif kaydedilir kaydedilmez kabul edilir ve
   * satış/işlemeye dönüştürülür (`complete` ise işleme işleri kalem
   * tarihleriyle tamamlanmış olur). Dönüşüm başarısız olursa teklif taslak
   * olarak kalır ve hata kullanıcıya gösterilir; listeden yeniden denenebilir.
   */
  private async finalizeIfAsked(
    quote: Quote,
    dto: CreateQuoteDto,
    userId?: string,
  ): Promise<QuoteWithConversion> {
    if (!dto.finalize) return quote;
    if (!userId) {
      throw new BadRequestException('Dönüştürme için kullanıcı gerekli.');
    }
    if (quote.replacesId) await this.assertCanReplace(quote);
    // Koşullu: kayıtla bu satır arasında başkası teklifi dönüştürdüyse ikinci satış açılmasın.
    const { affected } = await this.quotesRepo.update(
      { id: quote.id, status: In([QuoteStatus.DRAFT, QuoteStatus.SENT, QuoteStatus.REJECTED]) },
      { status: QuoteStatus.ACCEPTED, acceptedAt: ShopContext.now() },
    );
    if (!affected) throw new ConflictException('Teklif kaydedildi ama bu arada başkası kabul etti ya da dönüştürdü. Sayfayı yenileyin.');
    if (quote.replacesId) await this.takeOver(quote.id);
    const res = await this.convert(quote.id, userId, {
      completeProcessing: dto.finalize === 'complete',
      // Geriye dönük kayıt: müşteriye "iş kuyruğa alındı/hazır" bildirimi gitmez.
      quiet: true,
    });
    return Object.assign(res.quote, {
      conversion: {
        saleId: res.saleId,
        processingJobIds: res.processingJobIds,
        completed: dto.finalize === 'complete',
      },
    });
  }

  /**
   * Teklif kabul edilince kalemlerde tarifi duran (henüz stokta olmayan) malzeme stoğa eklenir ve
   * kalemin plakası olur. Ürün türü yoksa adlardan açılır; malzeme teklif (yoksa kabul) tarihinde
   * gelmiş sayılır (addedAt boşsa). Taslak / gönderilmiş / reddedilmiş teklif stoğa hiç dokunmaz.
   * İdempotent: plakası olan kalem atlanır.
   */
  private async materializePending(quote: Quote): Promise<void> {
    // Bu kalemlerden sırayla stok kalemi, satış ve iş açılır.
    if (quote.items) quote.items = ShopContext.keepOrder('quotes.items', quote.items);
    for (const it of quote.items ?? []) {
      if (!it.newMaterial || it.plateId) continue;
      const m = it.newMaterial as unknown as BatchPlateItemDto;
      const { plateIds } = await this.plateIntake.createBatch({
        items: [
          {
            ...m,
            // Bir kalem tek parçadır: tabakada her kayıt tek tabaka olduğundan
            // kopya/adet burada tek parçaya indirilir.
            copies: 1,
            addedAt:
              m.addedAt ??
              (quote.quoteDate ? trDay(quote.quoteDate) : undefined),
          },
        ],
      });
      await this.itemsRepo.update(it.id, { plateId: plateIds[0], newMaterial: null, itemName: null });
      it.plateId = plateIds[0];
      // Eager yüklenen `plate: null` ilişkisi kalırsa teklif kaydedilirken (cascade) plate_id'yi
      // yeniden boşaltır: ilişki de yeni plakaya bağlanır.
      it.plate = { id: plateIds[0] } as MaterialPlate;
      it.newMaterial = null;
      it.itemName = null;
    }
  }

  /**
   * Teklif geçmişi: tarih aralığı, müşteri ve malzeme (plaka) ile filtrelenir.
   * Karara bağlanmamış (DRAFT/SENT) teklifler daima en üstte, ardından tarihe
   * göre yeni→eski. Hiçbir filtre verilmezse son 1 haftalık kayıtlar gösterilir.
   */
  async findAll(query: QueryQuoteDto): Promise<PaginatedResult<Quote>> {
    // Sayfalama+sıralama yalnızca temel `quotes` tablosunda (join yok) yapılır —
    // ham CASE sıralaması join'lerle çakışmasın diye. İlişkiler (buyerCustomer,
    // items) ikinci adımda eager yüklenip sıra korunur.
    const qb = this.quotesRepo.createQueryBuilder('quote');

    if (query.buyerCustomerId) {
      qb.andWhere('quote.buyer_customer_id = :buyerCustomerId', {
        buyerCustomerId: query.buyerCustomerId,
      });
    }
    if (query.status) {
      qb.andWhere('quote.status = :status', { status: query.status });
    }
    if (query.plateId) {
      qb.andWhere(
        `EXISTS (SELECT 1 FROM quote_items qi
                 WHERE qi.quote_id = quote.id AND qi.plate_id = :plateId
                   AND qi.deleted_at IS NULL)`,
        { plateId: query.plateId },
      );
    }
    if (query.categoryId) {
      // Malzemeyi TÜR (kategori) olarak sorgula: kalemin plakası→şablon→kategori.
      qb.andWhere(
        `EXISTS (SELECT 1 FROM quote_items qi
                   JOIN material_plates mp ON mp.id = qi.plate_id
                   JOIN material_templates mt ON mt.id = mp.template_id
                  WHERE qi.quote_id = quote.id AND mt.category_id = :categoryId
                    AND qi.deleted_at IS NULL)`,
        { categoryId: query.categoryId },
      );
    }
    // Teklif tarihi: geriye dönük girişte girilen tarih, yoksa kayıt tarihi.
    const dateExpr = 'COALESCE(quote.quote_date, quote.created_at)';
    if (query.from) qb.andWhere(`${dateExpr} >= :from`, { from: filterFrom(query.from) });
    if (query.to) qb.andWhere(`${dateExpr} <= :to`, { to: filterTo(query.to) });
    const search = query.search?.trim();
    if (search) {
      // Müşteri teklifle aynı dükkândadır (yabancı anahtar denetimi), alt sorgu
      // başka dükkâna taşmaz.
      foldedWords(search).forEach((word, i) => {
        qb.andWhere(
          `(${sqlFold('quote.quote_no')} LIKE :qs${i} OR EXISTS (SELECT 1 FROM customers c
             WHERE c.id = quote.buyer_customer_id
               AND (${sqlFold('c.name')} LIKE :qs${i} OR ${sqlFold('c.company_name')} LIKE :qs${i})))`,
          { [`qs${i}`]: `%${word}%` },
        );
      });
    }

    const hasFilter = !!(
      search ||
      query.buyerCustomerId ||
      query.status ||
      query.plateId ||
      query.categoryId ||
      query.from ||
      query.to
    );
    if (!hasFilter) {
      const weekAgo = new Date();
      weekAgo.setDate(weekAgo.getDate() - 7);
      qb.andWhere(`${dateExpr} >= :weekAgo`, { weekAgo });
    }

    qb.orderBy(
      `CASE WHEN quote.status IN ('draft','sent') THEN 0 ELSE 1 END`,
      'ASC',
    )
      .addOrderBy(dateExpr, 'DESC')
      .addOrderBy('quote.created_at', 'DESC')
      .skip(query.skip)
      .take(query.limit);

    const [rows, total] = await qb.getManyAndCount();

    // items eager olsa da QueryBuilder otomatik yüklemez; sırayı koruyarak ekle.
    // Liste yalnız alıcı adını ve kalemlerin kendi alanlarını (tür, tutar,
    // stok kaynağı) gösterir: kalem → plaka → şablon → kategori/marka/renk/
    // ebat/kalınlık zinciri burada YÜKLENMEZ (liste klasör beklerken 8 sn'de
    // bir tazelenir). Düzenleme/yazdırma tam teklifi GET /quotes/:id ile alır.
    const ids = rows.map((r) => r.id);
    const full = ids.length
      ? await this.quotesRepo.find({
          where: { id: In(ids) },
          relations: { buyerCustomer: true, items: true },
          loadEagerRelations: false,
          withDeleted: true,
        })
      : [];
    const byId = new Map(full.map((q) => [q.id, q]));
    const ordered = rows.map((r) => byId.get(r.id) ?? r);
    await this.linkNumbers(ordered);

    return buildPaginatedResult(ordered, total, query.page, query.limit);
  }

  /** Runner'dan klasörleri yeniden ister; yalnız işe dönüşmüş teklifte. */
  async requestFolders(id: string): Promise<Quote> {
    const quote = await this.findOne(id);
    if (quote.status !== QuoteStatus.CONVERTED) {
      throw new BadRequestException(
        'Klasörler teklif işe dönüştürülünce açılır; önce teklifi işe dönüştürün.',
      );
    }
    await this.quotesRepo.update(id, { foldersRequestedAt: ShopContext.now() });
    return this.findOne(id);
  }

  async findOne(id: string): Promise<Quote> {
    const quote = await this.quotesRepo.findOne({
      where: { id },
      // Kalemdeki plaka tükenip soft-delete olsa bile adı teklifte/PDF'te
      // görünsün (aksi halde ürün adı "—" oluyordu).
      withDeleted: true,
    });
    if (!quote) {
      throw new NotFoundException('Teklif bulunamadı.');
    }
    if (hasTiedLines(quote.items)) {
      // Kalem sırası yazılmadan önceki teklif: satırların tablodaki yeri, girildikleri sıraya en yakın bilgidir.
      const rows: { id: string }[] = await this.dataSource.query(
        `SELECT id FROM quote_items WHERE quote_id = $1 ORDER BY created_at, ctid`,
        [id],
      );
      const pos = new Map(rows.map((r, i) => [r.id, i]));
      quote.items.sort((a, b) => (pos.get(a.id) ?? 0) - (pos.get(b.id) ?? 0));
    }
    await this.linkNumbers([quote]);
    return quote;
  }

  /** Yerine geçtiği / yerine verilen teklifin numarasını ekler. */
  private async linkNumbers(quotes: Quote[]): Promise<void> {
    const ids = [...new Set(quotes.flatMap((q) => [q.replacesId, q.replacedById]).filter((v): v is string => !!v))];
    if (!ids.length) return;
    const rows = await this.quotesRepo.find({ where: { id: In(ids) }, select: { id: true, quoteNo: true }, loadEagerRelations: false });
    const no = new Map(rows.map((r) => [r.id, r.quoteNo]));
    for (const q of quotes) {
      q.replacesNo = (q.replacesId && no.get(q.replacesId)) || null;
      q.replacedByNo = (q.replacedById && no.get(q.replacedById)) || null;
    }
  }

  /**
   * Teklifi makineye bağlar (yalnız rapor ve üretim kuyruğu). Her durumda çalışır: dönüşmüş teklifte doğan satış
   * kalemleri ve işler de aynı makineyi alır. Fiyat, stok, cari ve müşteriye giden çıktılar değişmez.
   */
  setMachine(id: string, dto: QuoteMachineDto): Promise<Quote> {
    return this.withQuoteLock(id, async () => {
      const quote = await this.findOne(id);
      const machineId = dto.machineId ?? null;
      const byItem = new Map((dto.items ?? []).map((i) => [i.id, i.machineId ?? null]));
      if ([...byItem.keys()].some((itemId) => !quote.items.some((i) => i.id === itemId))) {
        throw new BadRequestException('Kalem bu teklife ait değil.');
      }
      const wanted = [...new Set([machineId, ...byItem.values()].filter((v): v is string => !!v))];
      await this.dataSource.transaction(async (manager) => {
        if (wanted.length) {
          const found = await manager.count(Machine, { where: { id: In(wanted) } });
          if (found !== wanted.length) throw new BadRequestException('Makine bulunamadı.');
        }
        await manager.update(Quote, quote.id, { machineId });
        const own = new Map(quote.items.map((i) => [i.id, byItem.has(i.id) ? byItem.get(i.id)! : i.machineId ?? null]));
        for (const itemId of byItem.keys()) {
          await manager.update(QuoteItem, itemId, { machineId: own.get(itemId) ?? null });
        }
        if (quote.status !== QuoteStatus.CONVERTED) return;
        const jobs = await manager.find(ProcessingJob, {
          where: { quoteId: quote.id },
          order: { createdAt: 'ASC' },
          loadEagerRelations: false,
        });
        const saleItems = quote.convertedSaleId
          ? await manager.find(SaleItem, {
              where: { saleId: quote.convertedSaleId },
              order: { createdAt: 'ASC' },
              loadEagerRelations: false,
            })
          : [];
        const match = matchQuoteRecords(quote.items, jobs, saleItems);
        const machineOf = (itemId?: string) => (itemId ? own.get(itemId) : null) ?? machineId;
        for (const j of jobs) {
          await manager.update(ProcessingJob, j.id, { machineId: machineOf(match.jobs.get(j.id)) });
        }
        for (const s of saleItems) {
          await manager.update(SaleItem, s.id, { machineId: machineOf(match.saleItems.get(s.id)) });
        }
      });
      return this.findOne(id);
    });
  }

  /** Durum değiştirir (CONVERTED hariç; o yalnızca convert ile ayarlanır). */
  async setStatus(
    id: string,
    status: QuoteStatus,
    lost?: { lostReason?: string; lostNote?: string },
    answer?: CustomerAnswer,
    seenItemId?: string,
  ): Promise<Quote> {
    const opens = status === QuoteStatus.SENT || status === QuoteStatus.ACCEPTED;
    const saved = await this.withQuoteLock(id, () => this.setStatusLocked(id, status, lost, answer, seenItemId));
    if (opens && saved.replacesId) await this.takeOver(id);
    return saved;
  }

  private async setStatusLocked(
    id: string,
    status: QuoteStatus,
    lost?: { lostReason?: string; lostNote?: string },
    answer?: CustomerAnswer,
    seenItemId?: string,
  ): Promise<Quote> {
    const quote = await this.findOne(id);
    assertNotReplaced(quote);
    assertSeenItem(quote, seenItemId);
    if (answer) {
      // Müşteri yanıtı: durum ve içerik kilit altında yeniden bakılır (aynı anda iki yanıt, bakarken değişen fiyat).
      if (quote.status !== QuoteStatus.SENT) {
        throw new ConflictException('Bu teklif artık yanıt beklemiyor (onaylanmış, reddedilmiş ya da işletme geri almış).');
      }
      await answer.guard();
    }
    if (quote.status === QuoteStatus.CONVERTED) {
      throw new BadRequestException('Dönüştürülmüş teklif değiştirilemez.');
    }
    if (status === QuoteStatus.CONVERTED) {
      throw new BadRequestException(
        'CONVERTED durumu yalnızca dönüştürme (convert) ile ayarlanır.',
      );
    }
    if (status === QuoteStatus.SENT || status === QuoteStatus.ACCEPTED) await this.assertCanReplace(quote);
    // Kabul: tarifi duran malzeme şimdi stoğa girer (teklif kaydedilirken girmez).
    if (status === QuoteStatus.ACCEPTED) {
      await this.materializePending(quote);
    }
    const before = { ...quote };
    if (answer) quote.customerAnswers = [...(quote.customerAnswers ?? []), answer.log];
    if (answer?.record) {
      Object.assign(quote, answer.record);
    } else if (quote.status !== status && (status === QuoteStatus.SENT || status === QuoteStatus.DRAFT)) {
      // İşletme teklifi yeniden açtı: müşterinin eski yanıtı silinir ki bağlantıdan yeniden yanıtlayabilsin.
      Object.assign(quote, NO_DECISION);
    }
    quote.status = status;
    if (status === QuoteStatus.SENT) quote.sentAt ??= ShopContext.now();
    if (status === QuoteStatus.ACCEPTED) quote.acceptedAt = ShopContext.now();
    // Kaybedilen teklifin nedeni (dönüşüm raporu); başka duruma geçince temizlenir.
    quote.lostReason = status === QuoteStatus.REJECTED ? lost?.lostReason ?? quote.lostReason ?? null : null;
    quote.lostNote = status === QuoteStatus.REJECTED ? lost?.lostNote?.trim() || quote.lostNote || null : null;
    // Yalnız değişen sütunlar: `save` bu sırada yazılan "hatırlatıldı/paylaşıldı/görüldü" bilgisini siliyordu.
    await writeChanged(this.quotesRepo, before, quote);
    // Müşteri bildirimi (teklif hazır/onaylandı): commit sonrası olay; hata akışı bozmaz.
    this.eventEmitter.emit('quote.status-changed', { quoteId: quote.id, status });
    return quote;
  }

  /** Müşterinin değişiklik isteği: durum değişmez, istek geçmişe eklenir (önceki isteğin üstüne yazılmaz). */
  async addRevisionRequest(id: string, log: QuoteAnswer, record?: CustomerAnswer['record']): Promise<void> {
    await this.quotesRepo
      .createQueryBuilder()
      .update()
      .set({
        ...record,
        // Yeni istek: önceki isteğe verilen yanıt kalkar.
        ...(record ? NO_REPLY : {}),
        customerAnswers: () => `COALESCE(customer_answers, '[]'::jsonb) || CAST(:answerLog AS jsonb)`,
      })
      .where('id = :id AND status = :sent', { id, sent: QuoteStatus.SENT })
      .setParameter('answerLog', JSON.stringify([log]))
      .execute();
  }

  /** Teklifin müşteriye gönderilmiş eski hâlleri, yeniden eskiye. */
  async versions(id: string) {
    const quote = await this.findOne(id);
    const rows = await this.dataSource.getRepository(QuoteVersion).find({ where: { quoteId: id }, order: { version: 'DESC' } });
    const userIds = [...new Set(rows.map((r) => r.replacedById).filter((v): v is string => !!v))];
    const users: { id: string; full_name: string }[] = userIds.length
      ? await this.dataSource.query(`SELECT id, full_name FROM users WHERE id = ANY($1::uuid[])`, [userIds])
      : [];
    const names = new Map(users.map((u) => [u.id, u.full_name]));
    return {
      current: { version: quote.version, sentAt: quote.sentAt ?? null, answers: quote.customerAnswers ?? [] },
      versions: rows.map(({ replacedById, ...r }) => ({
        ...r,
        items: (r.items ?? []).map((i) => ({ ...i, strategy: strategyView(i.strategy as StoredStrategy | null, i.lineTotal as number) })),
        replacedBy: (replacedById && names.get(replacedById)) || null,
      })),
    };
  }

  /**
   * ACCEPTED teklifi gerçeğe döker. TEK transaction içinde:
   *  - SALE kalemleri tek bir Satış kaydına (SalesService.persist) → alıcı borçlanır,
   *  - PROCESSING kalemleri üretim kuyruğuna PENDING iş olarak (ProcessingService.persist,
   *    billOnCompletion=true) → tamamlanınca faturalanır.
   * Olaylar (sale.created) commit sonrası yayınlanır.
   */
  convert(
    id: string,
    soldById: string,
    opts: { completeProcessing?: boolean; quiet?: boolean; seenItemId?: string; credit?: { canOverride: boolean; override?: boolean } } = {},
  ): Promise<QuoteConversionResult> {
    // (durum kilit alındıktan sonra okunur: ikinci istek "zaten dönüştürülmüş" görür)
    return this.withQuoteLock(id, () => this.convertLocked(id, soldById, opts));
  }

  private async convertLocked(
    id: string,
    soldById: string,
    opts: { completeProcessing?: boolean; quiet?: boolean; seenItemId?: string; credit?: { canOverride: boolean; override?: boolean } } = {},
  ): Promise<QuoteConversionResult> {
    const quote = await this.findOne(id);
    if (quote.status === QuoteStatus.CONVERTED) {
      throw new BadRequestException('Teklif zaten dönüştürülmüş.');
    }
    assertSeenItem(quote, opts.seenItemId);
    if (quote.status !== QuoteStatus.ACCEPTED) {
      throw new BadRequestException(
        'Yalnızca ACCEPTED (kabul edilmiş) teklif dönüştürülebilir.',
      );
    }
    // (kaydet-ve-dönüştür yolunda durum doğrudan yazılır: bekleyen malzeme burada stoğa girer)
    await this.materializePending(quote);

    const saleLines = quote.items.filter(
      (i) => i.lineKind === QuoteLineKind.SALE,
    );
    const procLines = quote.items.filter(
      (i) => i.lineKind === QuoteLineKind.PROCESSING,
    );
    // Hizmet kalemleri: malzemesiz iş olarak kuyruğa (tamamlanınca faturalanır). Kombinasyon indirimi
    // paketteki hizmetlerin işlerine tutarlarıyla orantılı paylaştırılır (her işte görünür, toplamı aynı).
    const serviceLines = quote.items.filter(
      (i) => i.lineKind === QuoteLineKind.SERVICE,
    );
    const discount = Number(quote.discountAmount) || 0;
    const discountShare =
      discount > 0 && serviceLines.length
        ? shareDiscount(
            discountedLines(
              quote.discountBundleId ? await this.services.bundleTypeIds(quote.discountBundleId) : null,
              serviceLines,
              { amount: discount, label: quote.discountLabel },
            ).map((l) => ({ id: l.id, amount: Number(l.lineTotal) })),
            discount,
          )
        : new Map<string, number>();

    const events: { name: string; payload: unknown }[] = [];

    const outcome = await stockTransaction(this.dataSource, async (manager) => {
      // Tabakanın kesimden önceki ölçüsü ve sahibi: satış/işleme aşağıda
      // plakanın kalan ölçüsünü ve stoğunu düşürür, runner klasör adına tam
      // ölçüyü ve malzemenin kimin olduğunu yazar.
      const plateIds = [...new Set(quote.items.filter((i) => i.plateId).map((i) => i.plateId!))];
      const levels = plateIds.length
        ? await manager.find(StockLevel, { where: { plateId: In(plateIds) } })
        : [];
      const levelOwner = topLevelOwners(levels, quote.buyerCustomerId);
      const saleOnPlate = new Map(
        saleLines.filter((l) => l.plateId).map((l) => [l.plateId!, l] as const),
      );
      for (const it of quote.items) {
        if (!it.plate) continue;
        const owner = materialOwner(it, quote, saleOnPlate, levelOwner);
        await manager.update(QuoteItem, it.id, {
          sheetWidthMm: it.plate.widthMm ?? null,
          sheetHeightMm: it.plate.heightMm ?? null,
          materialOwnerKind: owner.kind,
          materialOwnerId: owner.customerId,
        });
      }

      let saleId: string | undefined;
      if (saleLines.length > 0) {
        // Kaleme özel tarih verilmişse (ilk verilen) satışın tarihine yansır.
        const saleLineDate = saleLines.find((l) => l.itemDate)?.itemDate;
        const saleDto: CreateSaleDto = {
          buyerCustomerId: quote.buyerCustomerId,
          ownerCustomerId: quote.ownerCustomerId ?? undefined,
          warehouseId: quote.warehouseId ?? undefined,
          currency: quote.currency,
          // Teklifteki KDV biçimi satışa aynen taşınır ('none' = KDV yok; ayar sonradan açılsa da eklenmez).
          vatMode: quote.vatMode === 'included' || quote.vatMode === 'excluded' ? quote.vatMode : 'none',
          paymentTermDays: quote.paymentTermDays ?? undefined,
          creditOverride: opts.credit?.override,
          // Kalem tarihi yoksa geriye dönük girilen teklif tarihi geçerlidir.
          saleDate: saleLineDate
            ? new Date(saleLineDate).toISOString()
            : quote.quoteDate
              ? new Date(quote.quoteDate).toISOString()
              : undefined,
          // Teklif (tümü) notu cari ekstre açıklamasına yansır.
          note: quote.note?.trim()
            ? `Teklif ${quote.quoteNo}: ${quote.note.trim()}`
            : `Teklif ${quote.quoteNo} → satış`,
          items: saleLines.map((l) => ({
            plateId: l.plateId ?? undefined,
            // Serbest (stoksuz) kalem: ad + fiyatlama birimi taşınır.
            itemName: l.plateId ? undefined : lineMaterialName(l),
            // Kalemde seçilen fiyatlandırma türü (tabaka adetle de satılabilir).
            billingUnit:
              l.billingUnit && MATERIAL_MEASUREMENT_TYPES.includes(l.billingUnit)
                ? l.billingUnit
                : undefined,
            // Asgariyle faturalanan ölçü (tekliftekiyle aynı tutar).
            billedMeasure: l.billedMeasure != null ? Number(l.billedMeasure) : undefined,
            // Tabakanın tamamı mı, yalnız kesilen parça mı stoktan düşülsün.
            consumeWhole: !!l.consumeWhole,
            quantity: Number(l.quantity),
            unitPrice: Number(l.unitPrice),
            machineId: l.machineId ?? quote.machineId ?? undefined,
            vatRate: l.vatRate != null ? Number(l.vatRate) : undefined,
            withholdingTenths: l.withholdingTenths || undefined,
            // Kalem notu → cari ekstrede satış açıklamasına eklenir.
            description: l.description ?? undefined,
            // Tabaka satışında kesilen ebat → kalan boy otomatik düşülsün.
            widthMm: l.widthMm != null ? Number(l.widthMm) : undefined,
            heightMm: l.heightMm != null ? Number(l.heightMm) : undefined,
            // Serbest kalemde stok kaynağı yok; plaka kaleminde varsayılan kendi stok.
            // (Müşterinin stokta kayıtlı olmayan malı stoksuzdur ama sahibi vardır.)
            stockSource: lineStockSource(l) ?? undefined,
            ownerSettlement: l.ownerSettlement ?? undefined,
            ownerAmount: l.ownerAmount != null ? Number(l.ownerAmount) : undefined,
            commissionPercent:
              l.commissionPercent != null
                ? Number(l.commissionPercent)
                : undefined,
          })),
        };
        // Dönüşüm taahhüt edilmiş bir satıştır: işletme stoğu yetmese de satış
        // tamamlanır (stok backorder olarak negatife düşebilir) ki aynı
        // transaction'daki işleme kalemleri de kuyruğa düzgün eklensin.
        const s = await this.salesService.persist(manager, saleDto, soldById, {
          allowNegativeStock: true,
          credit: opts.credit ? { canOverride: opts.credit.canOverride } : undefined,
          inTotal: quote.totalOnly,
        });
        saleId = s.result.sale.id;
        // Teklif yazıldıktan sonra devredilen malın sahibini satış belirler: klasör adına da o yazılır.
        for (const si of s.result.sale.items ?? []) {
          if (!si.plateId) continue;
          const own = si.stockSource === SaleStockSource.BUSINESS;
          const customerId = own ? null : s.result.sale.ownerCustomerId ?? null;
          for (const it of quote.items.filter((x) => x.plateId === si.plateId)) {
            await manager.update(QuoteItem, it.id, { materialOwnerKind: own ? 'business' : 'customer', materialOwnerId: customerId });
          }
        }
        events.push({ name: 'sale.created', payload: s.event });
      }

      const processingJobIds: string[] = [];
      const processingDates: (string | undefined)[] = [];
      for (const l of procLines) {
        const procDto: CreateProcessingJobDto = {
          plateId: l.plateId ?? undefined,
          // Müşteri talebinden açılan taslakta malzeme yoktur: iş satırın adıyla açılır, stoktan düşülmez.
          title: l.plateId ? undefined : l.itemName?.trim() || 'İşleme',
          customerId: quote.buyerCustomerId,
          billingUnit: l.billingUnit ?? undefined,
          quantity: Number(l.quantity),
          widthMm: l.widthMm != null ? Number(l.widthMm) : undefined,
          heightMm: l.heightMm != null ? Number(l.heightMm) : undefined,
          lengthMeters:
            l.lengthMeters != null ? Number(l.lengthMeters) : undefined,
          durationMinutes:
            l.durationMinutes != null ? Number(l.durationMinutes) : undefined,
          overrideRatePerUnit: Number(l.unitPrice),
          // Asgari tercihi ve teklifte asgariyle faturalanan ölçü işe aynen taşınır.
          noMinimum: minimumSkipped(l.minimumMode, quote.minimumOff) || undefined,
          billedQuantityValue: l.billedMeasure != null ? Number(l.billedMeasure) : l.plateId ? undefined : pricedMeasure(l),
          consumeWhole: !!l.consumeWhole,
          currency: quote.currency,
          warehouseId: quote.warehouseId ?? undefined,
          // Dönüşen işler kuyruğa PENDING girer, tamamlanınca faturalanır.
          billOnCompletion: true,
          inTotal: quote.totalOnly,
          quoteId: quote.id,
          // Kuyruk "Makineye göre" ve makine kazancı raporu için.
          machineId: l.machineId ?? quote.machineId ?? undefined,
          // Kaleme özel işlenme tarihi (yoksa teklif tarihi) işe yansır.
          processedAt: lineDateIso(l.itemDate, quote.quoteDate),
          promisedDate: quote.promisedDate ?? undefined,
          // Teklif notu (tümü) ve kalem notu → işleme tamamlanınca cari ekstre
          // açıklamasına yansır.
          note: [
            quote.note?.trim()
              ? `Teklif ${quote.quoteNo}: ${quote.note.trim()}`
              : `Teklif ${quote.quoteNo}`,
            // Malzemesiz işte ebat ayrı tutulmaz; atölye görsün diye nota yazılır.
            !l.plateId && l.widthMm && l.heightMm ? `${Number(l.widthMm)}×${Number(l.heightMm)} mm` : null,
            l.description?.trim() || null,
          ]
            .filter(Boolean)
            .join(' — '),
        };
        const job = await this.processingService.persist(
          manager,
          procDto,
          soldById,
        );
        processingJobIds.push(job.id);
        processingDates.push(lineDateIso(l.itemDate, quote.quoteDate));
      }

      for (const l of serviceLines) {
        const share = discountShare.get(l.id) ?? 0;
        const job = await this.processingService.persist(
          manager,
          {
            title: l.itemName ?? 'Hizmet',
            serviceTypeId: l.serviceTypeId ?? undefined,
            customerId: quote.buyerCustomerId,
            billingUnit: l.billingUnit ?? undefined,
            quantity: Number(l.quantity),
            overrideRatePerUnit: Number(l.unitPrice),
            discountAmount: share || undefined,
            currency: quote.currency,
            billOnCompletion: true,
            inTotal: quote.totalOnly,
            quoteId: quote.id,
            machineId: l.machineId ?? quote.machineId ?? undefined,
            processedAt: lineDateIso(l.itemDate, quote.quoteDate),
            promisedDate: quote.promisedDate ?? undefined,
            note: [
              quote.note?.trim()
                ? `Teklif ${quote.quoteNo}: ${quote.note.trim()}`
                : `Teklif ${quote.quoteNo}`,
              l.measureValue != null ? `ölçü ${Number(l.measureValue)}` : null,
              share ? `${quote.discountLabel ?? 'Kombinasyon indirimi'} payı −${share.toFixed(2)}` : null,
              l.description?.trim() || null,
            ]
              .filter(Boolean)
              .join(' — '),
          },
          soldById,
        );
        processingJobIds.push(job.id);
        processingDates.push(lineDateIso(l.itemDate, quote.quoteDate));
      }

      await manager.update(Quote, quote.id, {
        status: QuoteStatus.CONVERTED,
        convertedSaleId: saleId ?? null,
        convertedAt: ShopContext.now(),
        acceptedAt: quote.acceptedAt ?? ShopContext.now(),
      });
      if (quote.totalOnly) await settleQuoteTotal(manager, this.accountService, quote.id);

      return { saleId, processingJobIds, processingDates };
    });

    // Olaylar commit sonrası.
    for (const e of events) {
      this.eventEmitter.emit(e.name, e.payload);
    }

    // #1 "Tamamlanmış olarak ekle": dönüşen işleme işleri hemen COMPLETED yapılır
    // (stok düşer + faturalanır). Her biri kendi transaction'ında; biri hata
    // verirse diğerlerini engellemesin (iş yine kuyrukta tamamlanabilir).
    if (opts.completeProcessing) {
      for (const [k, jobId] of outcome.processingJobIds.entries()) {
        // Kalem (yoksa teklif) tarihi hem işlenme hem tamamlanma tarihidir:
        // geriye dönük iş bugün tamamlanmış görünmez.
        const day = outcome.processingDates[k];
        await this.processingService.setStatus(
          jobId,
          ProcessingStatus.COMPLETED,
          day ? { processedAt: day, completedAt: day } : {},
        );
      }
    } else if (!opts.quiet) {
      // Müşteri bildirimi: işler üretim kuyruğuna alındı (commit sonrası; dinleyici arka planda gönderir).
      for (const jobId of outcome.processingJobIds) this.eventEmitter.emit('job.queued', { jobId });
    }

    quote.status = QuoteStatus.CONVERTED;
    quote.convertedSaleId = outcome.saleId ?? null;
    quote.convertedAt = ShopContext.now();
    return {
      quote,
      saleId: outcome.saleId,
      processingJobIds: outcome.processingJobIds,
    };
  }

  /**
   * #2 Teklifi siler ve ekstreyi temizler. Tek transaction içinde:
   *  - teklife ait TÜM kuyruk (işleme) işlerini siler → stok iade + cari hareket
   *    kaldırma + bakiye yeniden hesaplama,
   *  - teklif satışa dönüştürülmüşse ilgili satışı geri alır (stok + cari),
   *  - teklif kalemlerini ve teklifi fiziksel olarak siler.
   * Böylece teklife ait borçlar ekstreden tamamen düşer.
   */
  remove(id: string): Promise<void> {
    return this.withQuoteLock(id, () => this.removeLocked(id));
  }

  private async removeLocked(id: string): Promise<void> {
    const quote = await this.findOne(id);
    await stockTransaction(this.dataSource, async (manager) => {
      // Teklife ait kuyruk işleri (stok + cari geri alınır, bakiye yeniden hesaplanır).
      await this.processingService.removeByQuote(manager, quote.id);

      // Dönüştürülmüş satış varsa onu da geri al.
      if (quote.convertedSaleId) {
        const affected = await this.salesService.reverseSale(
          manager,
          quote.convertedSaleId,
        );
        for (const customerId of affected) {
          await this.accountService.recomputeBalances(manager, customerId);
        }
      }

      if (quote.totalOnly && (await this.accountService.removeBySource(manager, LedgerSourceType.QUOTE, quote.id))) {
        await this.accountService.recomputeBalances(manager, quote.buyerCustomerId);
      }

      // Yerine yeni teklif verilmiş/verilecek teklifle bağ kopar; hazırlanan yeni teklif silinirse eskisi yeniden yanıtlanır.
      await manager.update(Quote, { replacesId: quote.id }, { replacesId: null });
      await manager.update(Quote, { replacedById: quote.id, lostReason: REPLACED }, { lostReason: 'other' });
      await manager.update(Quote, { replacedById: quote.id }, { replacedById: null });
      await manager.delete(QuoteVersion, { quoteId: quote.id });
      await manager.delete(QuoteItem, { quoteId: quote.id });
      await manager.delete(Quote, { id: quote.id });
    });
  }

  /** Teklif kalemlerini ve toplamlarını (işlem + baz para) hazırlar. */
  private async buildQuoteData(dto: CreateQuoteDto, previous: QuoteItem[] = []): Promise<{
    fields: Partial<Quote>;
    items: QuoteItem[];
    buyer: Customer;
  }> {
    const buyer = await this.customersService.findOne(dto.buyerCustomerId);
    if (dto.ownerCustomerId) {
      await this.customersService.findOne(dto.ownerCustomerId);
    }
    assertUntrackedOwner(dto);
    const currency = (dto.currency ?? this.defaultCurrency).toUpperCase();

    // Asgari fiyatlandırma: süreyle kalemde "iş en az X dakikadan başlar", m²/metre/adette en az
    // X'ten faturalanır. Teklif genelinde ya da kalemde kapatılabilir.
    const cut = dto.items.some((i) => i.lineKind !== QuoteLineKind.SERVICE)
      ? await this.settings.getCutPricing()
      : null;
    const mins: MeasureMinimums = {
      minArea: cut?.minArea,
      minMeters: cut?.minMeters,
      minPieces: cut?.minPieces,
    };

    // Düzenlenen teklifte zaten duran kalemin tabakası bu arada başka işte tükenip stoktan kalkmış olabilir: teklif yine
    // kaydedilir (dönüşümdeki kural). Tükenenin ölçüsü 0'dır, tekliftekine bakılır. Yeni kalemde tükenen seçilemez.
    const usedUp = new Map(
      previous
        .filter((i) => i.plateId && i.plate?.deletedAt)
        .map((i) => [i.plateId!, { measurementType: i.plate!.measurementType, widthMm: i.widthMm, heightMm: i.heightMm }] as const),
    );
    // Stoğa girmemiş kalem de katalogdaki malzeme türüyle yazılır; kabulden sonra dönüşüm onaya takılmasın.
    const fresh = dto.items.flatMap((i) => (!i.plateId && i.newMaterial ? [i.newMaterial] : []));
    await this.plateIntake.assertCategories(fresh);
    await this.plateIntake.assertVariants(fresh);
    const items: QuoteItem[] = [];
    for (const [lineIndex, rawDto] of dto.items.entries()) {
      const isTime = rawDto.billingUnit === MeasurementType.TIME;
      const skipMinimum = minimumSkipped(rawDto.minimumMode, dto.minimumOff);
      const minMinutes = skipMinimum ? 0 : cut?.minMinutes ?? 0;
      if (isTime && rawDto.durationMinutes == null) {
        throw new BadRequestException(
          'Süreyle fiyatlanan kalemde süre (dakika) girilmelidir.',
        );
      }
      const itemDto: QuoteItemDto = isTime
        ? {
            ...rawDto,
            durationMinutes:
              billedMinutes(rawDto.durationMinutes, minMinutes) ?? undefined,
          }
        : rawDto;
      // Hizmet kalemi: katalogdaki hizmet ve (ölçüye uyan ya da seçilen) kademe; ad ve birim katalogdan.
      if (itemDto.lineKind === QuoteLineKind.SERVICE) {
        if (!itemDto.serviceTypeId) {
          throw new BadRequestException('Hizmet kaleminde hizmet seçilmelidir.');
        }
        // Düzenlenen teklifte zaten duran kalemin hizmeti ya da kademesi katalogdan silinmiş olabilir: kalem kendi
        // adı ve birimiyle kalır, teklif yine kaydedilir (tükenen tabakadaki kural). Yeni kalemde silinmiş seçilemez.
        const kept = previous.find(
          (p) => p.serviceTypeId === itemDto.serviceTypeId && (p.serviceTierId ?? null) === (itemDto.serviceTierId ?? null),
        );
        const { type, tier } = await this.services
          .resolveLine(itemDto.serviceTypeId, itemDto.serviceTierId, itemDto.measureValue)
          .catch((err) => {
            if (!kept || !(err instanceof NotFoundException || err instanceof BadRequestException)) throw err;
            return {
              type: { id: kept.serviceTypeId!, name: kept.itemName ?? 'Hizmet', unit: kept.billingUnit ?? MeasurementType.PIECE },
              tier: kept.serviceTierId ? { id: kept.serviceTierId, name: null, unit: null } : null,
            };
          });
        items.push(
          this.itemsRepo.create({
            lineKind: QuoteLineKind.SERVICE,
            plateId: null,
            itemName: itemDto.itemName?.trim() || (tier?.name ? `${type.name} — ${tier.name}` : type.name),
            description: itemDto.description,
            quantity: itemDto.quantity,
            unitPrice: itemDto.unitPrice,
            lineTotal: lineTotalOf(itemDto.quantity, itemDto.unitPrice),
            itemDate: itemDto.itemDate ? new Date(itemDto.itemDate) : null,
            billingUnit: tier?.unit ?? type.unit,
            serviceTypeId: type.id,
            serviceTierId: tier?.id ?? null,
            measureValue: itemDto.measureValue ?? null,
            machineId: itemDto.machineId ?? null,
          }),
        );
        continue;
      }
      // Serbest (stoksuz) kalemde ve henüz stoğa girmemiş (tarifi duran) malzemede plaka yoktur.
      const pending = !itemDto.plateId && itemDto.newMaterial ? itemDto.newMaterial : null;
      const plate = itemDto.plateId
        ? usedUp.get(itemDto.plateId) ?? (await this.platesService.findOne(itemDto.plateId))
        : pending
          ? { measurementType: pending.measurementType, widthMm: pending.widthMm ?? null, heightMm: pending.heightMm ?? null }
          : null;
      const { lineTotal, billedMeasure } = this.computeLineTotal(
        itemDto,
        plate,
        skipMinimum ? {} : mins,
      );
      // Tabaka malzemede varsayılan: onayda tabakanın tamamı stoktan düşer (kalan fire).
      const sheet = !!(itemDto.plateId || pending) && plate?.measurementType === MeasurementType.AREA;
      items.push(
        this.itemsRepo.create({
          lineKind: itemDto.lineKind,
          plateId: itemDto.plateId ?? null,
          // (stoğa onayda girecek malzemenin tarifi; bkz. materializePending)
          newMaterial: pending ? ({ ...pending } as unknown as Record<string, unknown>) : null,
          templateId: itemDto.plateId ? null : itemDto.templateId ?? pending?.templateId ?? null,
          itemName: itemDto.plateId
            ? null
            : itemDto.itemName?.trim() || 'Malzeme',
          // Ad türden üretilir (saklı ad yalnız yedek); serbest ad yazıldıysa false.
          nameAuto: !itemDto.plateId && !pending && !!itemDto.templateId && !!itemDto.nameAuto,
          description: itemDto.description,
          quantity: itemDto.quantity,
          unitPrice: itemDto.unitPrice,
          lineTotal,
          itemDate: itemDto.itemDate ? new Date(itemDto.itemDate) : null,
          // m²/metre gösterimi ve hesabı için ölçü birimi ve ebatları (gerekirse
          // plakadan) kaleme yansıtılır — satış kaleminde de m² görünür.
          billingUnit: itemDto.billingUnit ?? plate?.measurementType ?? null,
          // Süreyle kalemde ebat yalnız kullanılan parçadır (u-dosyası ve
          // stoktan düşüm); verilmezse plakanın tamamı sayılır.
          widthMm: itemDto.widthMm ?? plate?.widthMm ?? null,
          heightMm: itemDto.heightMm ?? plate?.heightMm ?? null,
          lengthMeters: itemDto.lengthMeters ?? null,
          durationMinutes: isTime ? itemDto.durationMinutes ?? null : null,
          stockSource: itemDto.stockSource ?? null,
          ownerSettlement: itemDto.ownerSettlement ?? null,
          commissionPercent: itemDto.commissionPercent ?? null,
          ownerAmount: itemDto.ownerAmount ?? null,
          minimumMode: itemDto.minimumMode ?? null,
          machineId: itemDto.machineId ?? null,
          billedMeasure,
          consumeWhole: sheet ? itemDto.consumeWhole ?? true : null,
          strategy:
            rawDto.strategy && rawDto.lineKind === QuoteLineKind.PROCESSING
              ? await this.lineStrategy(rawDto, dto.buyerCustomerId, lineIndex + 1, previous, currency)
              : null,
        }),
      );
    }

    const totalOnly = dto.totalPrice != null;
    if (totalOnly) await this.spreadTotal(items, dto.totalPrice!);
    const subtotal = roundMoney(items.reduce((s, i) => s + Number(i.lineTotal), 0));
    // Hizmet kombinasyonu indirimi: paketteki hizmetlerin hepsi teklifteyse kendiliğinden (kullanıcı
    // bu teklifte kaldırmadıysa); ayrı satır olarak görünür.
    const discount =
      !totalOnly && !dto.discountOff && items.some((i) => i.serviceTypeId)
        ? bestBundle(await this.bundlesIn(currency), items.map((i) => ({ serviceTypeId: i.serviceTypeId, lineTotal: Number(i.lineTotal) })))
        : null;
    const discountAmount = discount?.amount ?? 0;
    // KDV: işletmede kapalıysa `vat` null ve toplam eskisi gibidir (docs/MALI.md). İndirim yalnız pakete
    // giren hizmet kalemlerine paylaştırılır (dönüşümdeki paylaştırmayla aynı kural).
    const bundleIds =
      discountAmount > 0 && discount?.bundle.id
        ? await this.services.bundleTypeIds(discount.bundle.id)
        : null;
    const vatLines = items.map((it, i) => ({
      amount: Number(it.lineTotal),
      vatRate: dto.items[i].vatRate,
      withholdingTenths: dto.items[i].withholdingTenths,
      discountable:
        discountAmount > 0
          ? !!it.serviceTypeId && (!bundleIds || bundleIds.includes(it.serviceTypeId))
          : true,
    }));
    const vat = totalOnly
      ? await totalVat(vatLines, (l) => this.fiscal.computeVat(dto.vatMode, l))
      : await this.fiscal.computeVat(dto.vatMode, vatLines, discountAmount);
    if (vat) {
      items.forEach((it, i) => {
        it.vatRate = vat.lines[i].vatRate;
        it.withholdingTenths = vat.lines[i].withholdingTenths;
        it.netAmount = vat.lines[i].net;
        it.vatAmount = vat.lines[i].vat;
      });
    }
    const total = vat ? vat.grandTotal : roundMoney(subtotal - discountAmount);
    const termDays = await this.fiscal.resolveTermDays(dto.paymentTermDays, buyer.paymentTermDays);
    // Depo bu işletmenin olmalı (arayüz yalnız onları gösterir; kimlik doğrudan istekle gelebilir).
    if (dto.warehouseId && !(await this.dataSource.getRepository(Warehouse).existsBy({ id: dto.warehouseId }))) {
      throw new BadRequestException('Depo bulunamadı.');
    }
    const conv = await this.currencyService.convert(
      total,
      currency,
      this.currencyService.baseCurrency,
    );

    return {
      fields: {
        buyerCustomerId: dto.buyerCustomerId,
        ownerCustomerId: dto.ownerCustomerId ?? null,
        machineId: dto.machineId ?? null,
        warehouseId: dto.warehouseId ?? null,
        validUntil: dto.validUntil ? new Date(dto.validUntil) : null,
        quoteDate: dto.quoteDate ? new Date(dto.quoteDate) : null,
        // Verilmediyse alan hiç yazılmaz: düzenlemede kayıtlı gün silinmesin.
        ...(dto.promisedDate !== undefined ? { promisedDate: dto.promisedDate } : {}),
        // Geriye dönük teklif (tarihi bugünden önce): runner kendiliğinden
        // "bugün" için klasör açmaz. Açıkça verilirse o değer geçerlidir.
        skipFolders:
          dto.skipFolders ??
          (!!dto.quoteDate && trDay(dto.quoteDate) < trDay(ShopContext.now())),
        currency,
        exchangeRate: conv.rate,
        subtotal,
        totalOnly,
        total,
        baseTotal: conv.amount,
        note: dto.note,
        discountAmount,
        discountLabel: discount ? bundleLabel(discount.bundle) : null,
        discountBundleId: discount?.bundle.id ?? null,
        discountOff: !!dto.discountOff,
        minimumOff: !!dto.minimumOff,
        vatMode: vat ? vat.mode : 'none',
        netTotal: vat ? vat.netTotal : 0,
        vatTotal: vat ? vat.vatTotal : 0,
        withholdingTotal: vat ? vat.withholdingTotal : 0,
        paymentTermDays: termDays,
        dueDate: dueDateOf(dto.quoteDate ? new Date(dto.quoteDate) : ShopContext.now(), termDays),
      },
      items: stampLines(items),
      buyer,
    };
  }

  /**
   * Toplam fiyatı kalemlere dağıtır (yalnız iç raporlar için). Ağırlık: stoktaki malzemede alış maliyeti, maliyeti
   * bilinmeyen malzeme, işleme ve hizmette formun önerdiği tutar; o da yoksa ötekilerin ortalaması (hiçbirinde yoksa eşit).
   */
  private async spreadTotal(items: QuoteItem[], total: number): Promise<void> {
    if (items.some((i) => i.lineKind === QuoteLineKind.SALE && isOwnersLine(i))) {
      throw new BadRequestException(TOTAL_NEEDS_OWN_STOCK);
    }
    const sold = items.filter((i) => i.lineKind === QuoteLineKind.SALE && i.plateId);
    const costs = sold.length ? await this.plateCosts.forPlates(sold.map((i) => i.plateId!)) : {};
    const weights = items.map((i) => {
      const c = i.lineKind === QuoteLineKind.SALE && i.plateId ? costs[i.plateId] : undefined;
      const cost = c?.unitCost
        ? c.unitCost * saleMeasure(c.unit, Number(i.quantity), Number(i.widthMm) || null, Number(i.heightMm) || null)
        : 0;
      return cost > 0 ? cost : Number(i.lineTotal);
    });
    // Ne maliyeti ne önerilen fiyatı bilinen kalem ötekilerin ortalaması kadar pay alır (payı sıfır kalmasın).
    const known = weights.filter((w) => w > 0);
    const average = known.reduce((s, w) => s + w, 0) / (known.length || 1);
    const shares = splitTotal(total, weights.map((w) => (w > 0 ? w : average)));
    items.forEach((i, k) => {
      i.lineTotal = shares[k];
      const measure = pricedMeasure(i);
      i.unitPrice = measure > 0 ? round(shares[k] / measure, 6) : 0;
      i.strategy = null;
    });
  }

  /** Kombinasyon indirimleri; sabit tutarlı olan ₺ yazılıdır, teklif başka birimdeyse bugünkü kurla çevrilir. */
  private async bundlesIn(currency: string) {
    const list = await this.services.activeBundles();
    if (currency === this.currencyService.baseCurrency) return list;
    return Promise.all(
      list.map(async (b) =>
        b.discountKind === 'fixed' ? { ...b, discountValue: (await this.currencyService.convert(Number(b.discountValue), this.currencyService.baseCurrency, currency)).amount } : b,
      ),
    );
  }

  /**
   * Kalemin fiyat stratejisi. Değişmeden taşınan kalemde (düzenleme, kopyalama) eski hesap olduğu gibi kalır: strateji
   * değişmiş ya da silinmiş olsa da eski teklifin fiyatı oynamaz. Yeni hesapta sunucu yeniden hesaplar.
   */
  private async lineStrategy(dto: QuoteItemDto, customerId: string, lineNo: number, previous: QuoteItem[], currency: string): Promise<QuoteItem['strategy']> {
    const s = dto.strategy!;
    if (s.keepItemId) {
      const kept =
        previous.find((p) => p.id === s.keepItemId && p.strategy) ??
        previous.find((p) => p.strategy && p.strategy.code === s.code && Math.abs(p.strategy.price - Number(s.price)) < 0.005) ??
        (await this.itemsRepo.findOne({ where: { id: s.keepItemId }, loadEagerRelations: false }));
      if (kept?.strategy) return kept.strategy;
      throw new ConflictException({
        code: 'STRATEGY_CHANGED',
        message: `${lineNo}. kalem: strateji hesabı bulunamadı (kaynak teklif bu arada değişmiş). Fiyatı yeniden hesaplayın ya da stratejiyi kaldırın.`,
      });
    }
    return this.strategies.forQuoteLine(
      s,
      {
        billingUnit: dto.billingUnit,
        quantity: dto.quantity,
        widthMm: dto.widthMm,
        heightMm: dto.heightMm,
        lengthMeters: dto.lengthMeters,
        durationMinutes: dto.durationMinutes,
        plateId: dto.plateId,
        templateId: dto.plateId ? undefined : dto.newMaterial?.templateId ?? dto.templateId,
      },
      customerId,
      lineNo,
      currency,
    );
  }

  /**
   * Bir teklif kaleminin satır toplamı (tahmin). Birim fiyat ölçü birimine göre
   * uygulanır: m² malzemede tabakanın (kalan) en×boy'undan hesaplanan m² ile,
   * metre/adet malzemede ilgili miktar ile çarpılır. Böylece "birim 1000" girdisi
   * tabaka değil m² (veya metre/adet) başına 1000 anlamına gelir.
   */
  private computeLineTotal(
    item: QuoteItemDto,
    plate: {
      measurementType?: MeasurementType;
      widthMm?: number | null;
      heightMm?: number | null;
    } | null,
    mins: MeasureMinimums = {},
  ): { lineTotal: number; billedMeasure: number | null } {
    const billingUnit =
      item.billingUnit ?? plate?.measurementType ?? MeasurementType.AREA;
    const widthMm = item.widthMm ?? plate?.widthMm ?? null;
    const heightMm = item.heightMm ?? plate?.heightMm ?? null;
    // m² seçili ama ebat yoksa adet bazına düş (güvenli geri dönüş).
    if (
      billingUnit === MeasurementType.AREA &&
      (widthMm == null || heightMm == null)
    ) {
      return { lineTotal: lineTotalOf(item.quantity, item.unitPrice), billedMeasure: null };
    }
    // Asgari (m² / metre / adet): ölçü asgarinin altındaysa asgari faturalanır.
    const priced = (measure: number) => {
      const { billed } =
        billingUnit === MeasurementType.TIME
          ? { billed: null }
          : minimumMeasure(billingUnit, measure, mins);
      return {
        lineTotal: roundMoney((billed ?? measure) * item.unitPrice),
        billedMeasure: billed,
      };
    };
    // Metre (şerit/rulo) SATIŞINDA metre, quantity alanında taşınır (satış
    // dönüşümü de quantity × birim fiyat hesaplar) — lengthMeters verilmemişse
    // hata fırlatma, quantity'yi metre kabul et.
    if (billingUnit === MeasurementType.LENGTH && item.lengthMeters == null) {
      return priced(Number(item.quantity));
    }
    const quantityValue = computeQuantityValue({
      billingUnit,
      durationMinutes: item.durationMinutes,
      quantity: item.quantity,
      widthMm,
      heightMm,
      lengthMeters: item.lengthMeters,
    });
    return priced(quantityValue);
  }
}
