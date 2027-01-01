import { FieldAppointment } from "../../field/entities/field-appointment.entity";
import { FieldAttachment } from "../../field/entities/field-attachment.entity";
import { FieldProof } from "../../field/entities/field-proof.entity";
import { stockTransaction } from '../../../common/shop/stock-transaction';
import { UsedSize } from "../../materials/plate-name.util";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { InjectRepository } from "@nestjs/typeorm";
import { DataSource, EntityManager, In, IsNull, LessThan, Repository } from "typeorm";
import { BusinessConfig } from "../../../config/configuration";
import { LedgerSourceType } from "../../../common/enums/ledger-source-type.enum";
import { MeasurementType } from "../../../common/enums/measurement-type.enum";
import { ProcessingStatus } from "../../../common/enums/processing-status.enum";
import {
  buildPaginatedResult,
  PaginatedResult,
} from "../../../common/dto/paginated-result";
import { roundMoney } from "../../../common/utils/area.util";
import { trDayEndOf, trDayStartOf } from "../../../common/utils/tr-day.util";
import { billedMinutes, computeQuantityValue, stockUseOf } from "../processing-calc.util";
import { PlatesService } from "../../materials/services/plates.service";
import { WarehousesService } from "../../warehouses/warehouses.service";
import { CurrencyService } from "../../currency/currency.service";
import { SettingsService } from "../../settings/settings.service";
import { amountFor, CustomerAccountService } from "../../customers/services/customer-account.service";
import { settleQuoteTotal } from "../../quotes/quote-total";
import { MaterialPlate } from "../../materials/entities/material-plate.entity";
import { MaterialSize } from '../../materials/entities/material-size.entity';
import { StockLevel } from "../../materials/entities/stock-level.entity";
import { ProcessingJob } from "../entities/processing-job.entity";
import { CreateProcessingJobDto } from "../dto/create-processing-job.dto";
import { QueryProcessingJobDto } from "../dto/query-processing-job.dto";
import { ProcessingRatesService } from "./processing-rates.service";
import { foldedWords, sqlFold } from "../../../common/utils/search.util";
import { ShopContext } from "../../../common/shop/shop-context";
import { trDay } from '../../../common/utils/tr-day.util';
import { StockMovement } from "../../stock/entities/stock-movement.entity";
import { placeInSlots } from './queue-order.util';

export interface ProcessingQueueGroup {
  machineId: string | null;
  machineName: string;
  jobs: ProcessingJob[];
}

@Injectable()
export class ProcessingService {
  private readonly logger = new Logger(ProcessingService.name);
  private readonly business: BusinessConfig;
  private readonly defaultWarehouseCode: string;

  constructor(
    @InjectRepository(ProcessingJob)
    private readonly jobsRepo: Repository<ProcessingJob>,
    private readonly platesService: PlatesService,
    private readonly ratesService: ProcessingRatesService,
    private readonly accountService: CustomerAccountService,
    private readonly warehousesService: WarehousesService,
    private readonly currencyService: CurrencyService,
    private readonly settings: SettingsService,
    private readonly dataSource: DataSource,
    configService: ConfigService,
    // Müşteri bildirimi olayları (yoksa yayınlanmaz: birim testleri).
    @Optional() private readonly events?: EventEmitter2,
  ) {
    this.business = configService.get<BusinessConfig>("business")!;
    this.defaultWarehouseCode =
      configService.get<string>("business.defaultWarehouseCode") ?? "MERKEZ";
  }

  /**
   * İşleme kaydı oluşturur (kendi transaction'ında). Teklif dönüşümü gibi dış bir
   * transaction içinden çağrılmak istenirse `persist()` doğrudan kullanılabilir.
   */
  /**
   * Adet/metre işinde malzeme kimin stoğundan düşer? İşletmenin bu kalemde malı yoksa ve işin müşterisinin emanet malı
   * varsa müşterininkinden (yoksa müşterinin malı hiç azalmıyor, rulo işletme stoğunu eksiye düşürüyordu).
   */
  private async stockOwnerFor(manager: EntityManager, plate: MaterialPlate, customerId?: string | null): Promise<string | null> {
    if (!customerId || plate.measurementType === MeasurementType.AREA) return null; // tabaka ebattan düşer
    const top = async (ownerCustomerId: string | null) =>
      Number(
        (
          await manager.findOne(StockLevel, {
            where: { plateId: plate.id, ownerCustomerId: ownerCustomerId ?? IsNull() },
            order: { quantity: "DESC" },
            loadEagerRelations: false,
          })
        )?.quantity ?? 0,
      );
    if ((await top(null)) > 0) return null;
    return (await top(customerId)) > 0 ? customerId : null;
  }

  /**
   * Stoktan düşecek miktar, malzemenin stok biriminde. Rulo/şeridin stoğu metredir: uzunluk × adet düşer (yalnız adet
   * düşülürken 12 metrelik iş rulodan 1 metre eksiltiyordu). Uzunluk bilinmiyorsa (süreyle iş) adet geçerlidir.
   */
  private usedQuantity(plate: MaterialPlate, quantity: number, lengthM?: number | string | null): number {
    return stockUseOf(plate.measurementType, quantity, lengthM);
  }

  /** İşin malzemesi kimin stoğundan düşmüştü (iptal ve silmede oraya döner)? */
  private async consumedOwnerOf(manager: EntityManager, jobId: string): Promise<string | null> {
    const last = await manager.findOne(StockMovement, {
      where: { refType: "processing_job", refId: jobId, quantity: LessThan(0) },
      order: { createdAt: "DESC" },
      loadEagerRelations: false,
    });
    return last?.ownerCustomerId ?? null;
  }

  async create(
    dto: CreateProcessingJobDto,
    processedById: string,
  ): Promise<ProcessingJob> {
    const job = await stockTransaction(this.dataSource, (manager) =>
      this.persist(manager, dto, processedById),
    );
    // Müşteri bildirimi: iş kuyruğa alındı (commit sonrası).
    this.events?.emit('job.queued', { jobId: job.id });
    return job;
  }

  /**
   * İşleme kaydının çekirdek mantığı — verilen EntityManager içinde çalışır:
   *  1) faturalama birimini ve etkin birim fiyatını çözer,
   *  2) ölçü miktarını (m²/metre/adet) ve maliyeti hesaplar (+ baz para çevrimi),
   *  3) ANINDA faturalama ise stok düşer + cariye DEBIT yazar,
   *  4) TAMAMLANINCA faturalama ise (billOnCompletion) iş PENDING kaydedilir;
   *     stok/borç COMPLETED geçişinde uygulanır.
   */
  async persist(
    manager: EntityManager,
    dto: CreateProcessingJobDto,
    processedById: string,
  ): Promise<ProcessingJob> {
    // Plakayı transaction İÇİNDE ve withDeleted ile yükle: aynı teklifte aynı
    // malzeme HEM satılıp (tabaka tamamen tükenince plaka soft-delete olur) HEM
    // işlendiğinde, satış plakayı kaldırmış olsa bile işleme kalemi kuyruğa
    // eklenebilsin (işleme dönüşümde ertelenir; yalnızca plaka bilgisi gerekir).
    // Hizmet işi (harf büküm, montaj …): malzemesi yok; miktar doğrudan hizmetin biriminde (metre, adet,
    // m², saat) verilir, stoktan bir şey düşülmez.
    const service = !dto.plateId;
    if (service && !dto.title?.trim()) {
      throw new BadRequestException("Malzemesiz (hizmet) işin adı verilmelidir.");
    }
    const plate = service
      ? null
      : await manager.findOne(MaterialPlate, {
          where: { id: dto.plateId! },
          withDeleted: true,
        });
    if (!service && !plate) {
      throw new NotFoundException("Stok kalemi bulunamadı.");
    }
    const quantity = dto.quantity ?? 1;
    const billingUnit =
      dto.billingUnit ??
      plate?.measurementType ??
      (service ? MeasurementType.PIECE : MeasurementType.AREA);

    const ratePerUnit = await this.resolveRate(dto);
    const isTime = billingUnit === MeasurementType.TIME;
    if (isTime && !service && dto.durationMinutes == null) {
      throw new BadRequestException(
        "Süreyle faturalanan işte süre (dakika) girilmelidir.",
      );
    }
    const minMinutes =
      isTime && !service && !dto.noMinimum
        ? (await this.settings.getCutPricing()).minMinutes
        : 0;
    const { quantityValue: measuredValue, widthMm, heightMm, lengthM, durationMinutes } = service
      ? { quantityValue: quantity, widthMm: null, heightMm: null, lengthM: null, durationMinutes: null }
      : this.computeQuantity(billingUnit, dto, plate!, quantity, minMinutes);
    // Faturalanan ölçü verildiyse (teklifte asgariyle hesaplanan) ücret onun üzerinden.
    const quantityValue =
      dto.billedQuantityValue != null ? Number(dto.billedQuantityValue) : measuredValue;

    const laborCost = roundMoney(quantityValue * ratePerUnit);
    const extraCost = roundMoney(dto.extraCost ?? 0);
    const discountAmount = roundMoney(Math.min(dto.discountAmount ?? 0, laborCost + extraCost));
    const totalCost = roundMoney(laborCost + extraCost - discountAmount);

    const currency = (
      dto.currency ?? this.business.defaultCurrency
    ).toUpperCase();
    const processedAt = dto.processedAt
      ? new Date(dto.processedAt)
      : ShopContext.now();
    const { amount: baseTotalCost, rate: exchangeRate } =
      await this.currencyService.convert(
        totalCost,
        currency,
        this.currencyService.baseCurrency,
        processedAt,
      );

    const billIntent = dto.bill ?? true;
    const consumeIntent = !service && (dto.consumeStock ?? true);
    const willBillIntent = billIntent && !!dto.customerId;
    if (billIntent && !dto.customerId && totalCost > 0) {
      throw new BadRequestException(
        "İşleme faturalanacaksa bir müşteri (customerId) seçilmelidir.",
      );
    }

    // Faturalama tamamlanmaya ertelendi mi? (sadece faturalanacak işlerde anlamlı)
    const deferred = billIntent && (dto.billOnCompletion ?? false);
    const status =
      dto.status ??
      (deferred ? ProcessingStatus.PENDING : ProcessingStatus.COMPLETED);

    const stockOwner = consumeIntent && plate ? await this.stockOwnerFor(manager, plate, dto.customerId) : null;
    const warehouse = consumeIntent
      ? dto.warehouseId
        ? await this.warehousesService.findOne(dto.warehouseId, manager)
        : await this.warehousesService.resolveDefault(
            this.defaultWarehouseCode,
            manager,
            plate && plate.measurementType !== MeasurementType.AREA
              ? [{ plateId: plate.id, quantity: this.usedQuantity(plate, quantity, lengthM), ownerCustomerId: stockOwner }]
              : [],
          )
      : null;

    const used = plate ? this.usedQuantity(plate, quantity, lengthM) : quantity;
    // Anında etkiler yalnızca erteleme YOKSA uygulanır.
    const consumeNow = !deferred && consumeIntent && !!warehouse;
    const billNow = !deferred && willBillIntent && baseTotalCost > 0;

    const job = manager.create(ProcessingJob, {
      plateId: plate?.id ?? null,
      title: service ? dto.title!.trim() : null,
      serviceTypeId: dto.serviceTypeId ?? null,
      customerId: dto.customerId,
      processedById,
      warehouseId: warehouse?.id,
      machineId: dto.machineId ?? null,
      ratePresetId: dto.ratePresetId,
      status,
      processedAt,
      completedAt: status === ProcessingStatus.COMPLETED ? processedAt : null,
      quantity,
      widthMm,
      heightMm,
      lengthM,
      durationMinutes,
      billingUnit,
      quantityValue,
      ratePerUnit,
      laborCost,
      extraCost,
      discountAmount,
      consumeWhole: !!dto.consumeWhole,
      totalCost,
      currency,
      exchangeRate,
      baseTotalCost,
      isBilled: billNow,
      billOnCompletion: deferred,
      inTotal: !!dto.inTotal,
      stockConsumed: consumeNow,
      consumedQuantity: consumeNow ? used : 0,
      quoteId: dto.quoteId ?? null,
      promisedDate: dto.promisedDate ?? null,
      note: dto.note,
    });
    const saved = await manager.save(job);

    if (consumeNow) {
      // Tabaka (AREA) işinde giyotin kesim: kesim en/boyuna göre en VEYA boy
      // düşülür (enlemesine dahil). Düşülen eksen iptal için saklanır. Süreyle
      // faturalanan işte de kullanılan parça girildiyse o kadarı düşülür.
      const byDims = billingUnit === MeasurementType.AREA || isTime;
      const cut = await this.platesService.consume({
        plateId: plate!.id,
        warehouseId: warehouse!.id,
        quantity: used,
        whole: !!dto.consumeWhole,
        consumedWidthMm: byDims ? widthMm : null,
        consumedHeightMm: byDims ? heightMm : null,
        areaM2: billingUnit === MeasurementType.AREA ? measuredValue : null,
        ownerCustomerId: stockOwner,
        manager,
        movement: { type: "processing", refType: "processing_job", refId: saved.id },
      });
      if (cut.widthReducedMm > 0 || cut.heightReducedMm > 0) {
        saved.consumedWidthMm = cut.widthReducedMm || null;
        saved.consumedHeightMm = cut.heightReducedMm || null;
        await manager.save(saved);
      }
    }

    if (billNow) {
      await this.accountService.applyDebit(manager, {
        customerId: dto.customerId!,
        amount: totalCost,
        currency,
        sourceType: LedgerSourceType.PROCESSING,
        sourceId: saved.id,
        description: this.processingDescription(
          plate,
          quantityValue,
          billingUnit,
          dto.note,
          saved.title,
          saved,
        ),
        occurredAt: saved.processedAt,
      });
    }

    return saved;
  }

  /**
   * Üretim kuyruğunda durum değiştirir.
   *  - COMPLETED → (idempotent) henüz düşülmemiş stoğu düşer; ertelenmiş faturayı
   *    (billOnCompletion) cariye DEBIT olarak yazar; completedAt damgalar.
   *  - CANCELLED → tüketilen stoğu iade eder; yazılmış borcu CREDIT ile geri alır.
   */
  async setStatus(
    id: string,
    status: ProcessingStatus,
    opts: {
      finalAmount?: number;
      offcutWidthMm?: number;
      offcutHeightMm?: number;
      // "Tamamla" öncesi kullanıcının seçtiği işlenme/tamamlanma tarihleri (ops.).
      processedAt?: string;
      completedAt?: string;
      /** false: müşteri bildirimi gönderilmez (geriye dönük tamamlama). */
      notify?: boolean;
    } = {},
  ): Promise<ProcessingJob> {
    // Fire/kalan parça bağlamı — transaction İÇİNDE (tüketimden önce) yakalanır,
    // plaka kaydı transaction commit SONRASI oluşturulur (best-effort).
    // (Ref nesnesi: closure içindeki atamayı TS akış analizi izleyemiyor.)
    const offcutRef: {
      value: {
        templateId: string;
        name: string;
        ownerCustomerId: string | null;
        warehouseId?: string;
        /** Kesildiği malzemenin özellikleri: verilmezse parça türün varsayılanına döner (10 mm parça kalınlıksız kalır). */
        kind: { brandId?: string; colorId?: string; thicknessId?: string; variant?: string };
        size: { id: string; widthMm: number; heightMm: number } | null;
      } | null;
    } = { value: null };
    const alreadyDone = { value: false };

    const saved = await stockTransaction(this.dataSource, async (manager) => {
      const job = await manager.findOne(ProcessingJob, {
        where: { id },
        lock: { mode: "for_no_key_update" },
        loadEagerRelations: false,
      });
      if (!job) {
        throw new NotFoundException("İşleme kaydı bulunamadı.");
      }

      // Bitmiş iş: ikinci cihazda açık kalan eski ekrandan gelen istek işi yeniden bitirmez (kalan parça
      // iki kez eklenirdi), tutarını borçtan habersiz değiştirmez, borcu yazılmışken kuyruğa döndürmez.
      if (
        job.status === ProcessingStatus.COMPLETED &&
        status !== ProcessingStatus.CANCELLED &&
        this.effectsApplied(job)
      ) {
        const sameTotal = opts.finalAmount == null || roundMoney(opts.finalAmount) === roundMoney(Number(job.totalCost));
        if (status === ProcessingStatus.COMPLETED && sameTotal) {
          alreadyDone.value = true;
          return job;
        }
        throw new ConflictException("Bu iş zaten tamamlanmış. Sayfayı yenileyin.");
      }

      if (status === ProcessingStatus.COMPLETED) {
        // "Tamamla" öncesi tarih düzenlemesi: verilmişse işlenme tarihini güncelle
        // ve tamamlanma tarihini kullanıcının seçimiyle damgala (yoksa "şimdi").
        // Bu tarih hem işe hem (faturalanmışsa) cari ekstre hareketine uygulanır.
        if (opts.processedAt) {
          job.processedAt = new Date(opts.processedAt);
        }
        const completionDate = opts.completedAt
          ? new Date(opts.completedAt)
          : (job.completedAt ?? ShopContext.now());

        // Plaka (malzeme türü + ad) ekstre açıklaması için yüklenir.
        // (hizmet işinde malzeme yok: plateId boş — boş koşulla sorgulanmaz)
        const plate = job.plateId
          ? await manager.findOne(MaterialPlate, {
              where: { id: job.plateId },
              withDeleted: true,
            })
          : null;

        // Fire/kalan parça istendi mi? Kaynak plakanın SAHİBİNİ stok tüketilip
        // seviye kaydı silinmeden ÖNCE yakala (tam tükenmede seviyeler silinir).
        if (
          opts.offcutWidthMm &&
          opts.offcutHeightMm &&
          plate?.measurementType === MeasurementType.AREA &&
          plate.templateId
        ) {
          const lvl = await manager.findOne(StockLevel, {
            where: { plateId: job.plateId! },
            order: { quantity: "DESC" },
          });
          const size = plate.sizeId ? await manager.findOne(MaterialSize, { where: { id: plate.sizeId } }) : null;
          offcutRef.value = {
            templateId: plate.templateId,
            name: `${plate.name} (kalan)`,
            ownerCustomerId: lvl?.ownerCustomerId ?? null,
            warehouseId: job.warehouseId ?? undefined,
            kind: {
              brandId: plate.brandId ?? undefined,
              colorId: plate.colorId ?? undefined,
              thicknessId: plate.thicknessId ?? undefined,
              variant: plate.variant ?? undefined,
            },
            size: size ? { id: size.id, widthMm: Number(size.widthMm), heightMm: Number(size.heightMm) } : null,
          };
        }
        // İş bitiminde pazarlıkla belirlenen nihai tutar verildiyse, işin
        // ücretini güncelle; faturalama bu yeni tutar üzerinden yapılır.
        if (opts.finalAmount != null) {
          const final = roundMoney(opts.finalAmount);
          job.totalCost = final;
          job.laborCost = roundMoney(
            Math.max(0, final - Number(job.extraCost)),
          );
          const conv = await this.currencyService.convert(
            final,
            job.currency,
            this.currencyService.baseCurrency,
            ShopContext.now(),
          );
          job.baseTotalCost = conv.amount;
          job.exchangeRate = conv.rate;
        }
        if (!job.stockConsumed && job.warehouseId) {
          // Karar PLAKA tipine göre (job.billingUnit'e değil): TABAKA (AREA)
          // malzemede stok her zaman m²/ebattan düşülür → "Yetersiz stok (adet)"
          // hatası oluşmaz. AREA dışı malzemede mevcut kadar adet düşülür.
          if (plate?.measurementType === MeasurementType.AREA) {
            const cut = await this.platesService.consume({
              plateId: job.plateId!,
              warehouseId: job.warehouseId,
              quantity: Number(job.quantity),
              whole: !!job.consumeWhole,
              consumedWidthMm: job.widthMm != null ? Number(job.widthMm) : null,
              consumedHeightMm:
                job.heightMm != null ? Number(job.heightMm) : null,
              // Süreyle işte quantityValue saattir, m² değil.
              areaM2:
                job.billingUnit !== MeasurementType.TIME &&
                job.quantityValue != null
                  ? Number(job.quantityValue)
                  : null,
              movement: { type: "processing", refType: "processing_job", refId: job.id },
              manager,
              // İş fiilen tamamlandı: kalan stok talep edilenden az olsa bile
              // (örn. tabaka teklifte ayrıca satılıp tükenmişse) tamamlamayı
              // engelleme — mevcut kadarını düş/tüket, "Yetersiz stok" verme.
              allowNegative: true,
            });
            job.consumedWidthMm = cut.widthReducedMm || null;
            job.consumedHeightMm = cut.heightReducedMm || null;
            job.consumedQuantity = 0;
          } else {
            // İşletme stoğundan mevcut kadarını düş — yetersizse tamamlamayı
            // engelleme (örn. konsinye plakada işletme stoğu 0 olabilir).
            // Mevcut, İŞİN deposundaki miktardır (kalemin bütün depolardaki toplamı değil).
            const owner = plate ? await this.stockOwnerFor(manager, plate, job.customerId) : null;
            const needed = plate ? this.usedQuantity(plate, Number(job.quantity), job.lengthM) : Number(job.quantity);
            const levelIn = (warehouseId: string) =>
              manager.findOne(StockLevel, {
                where: { plateId: job.plateId!, warehouseId, ownerCustomerId: owner ?? IsNull() },
                lock: { mode: "for_no_key_update" },
                loadEagerRelations: false,
              });
            let level = plate ? await levelIn(job.warehouseId) : null;
            if (plate && !(Number(level?.quantity ?? 0) > 0)) {
              // İş açıldığında seçilen depoda mal yok ama başka depoda olabilir (iş sessizce stoktan düşmeden bitmesin).
              const holder = await this.warehousesService.resolveDefault(this.defaultWarehouseCode, manager, [
                { plateId: plate.id, quantity: needed, ownerCustomerId: owner },
              ]);
              const other = holder.id === job.warehouseId ? null : await levelIn(holder.id);
              if (Number(other?.quantity ?? 0) > 0) {
                level = other;
                job.warehouseId = holder.id; // iptalde aynı depoya döner
              }
            }
            const available = Math.max(0, Number(level?.quantity ?? 0));
            const consume = Math.min(needed, available);
            if (consume > 0) {
              await this.platesService.adjustStock(
                job.plateId!,
                job.warehouseId,
                -consume,
                owner,
                manager,
                false,
                { type: "processing", refType: "processing_job", refId: job.id },
              );
            }
            job.consumedQuantity = consume;
          }
          job.stockConsumed = true;
        }
        if (
          !job.isBilled &&
          !job.inTotal &&
          job.billOnCompletion &&
          job.customerId &&
          Number(job.baseTotalCost) > 0
        ) {
          await this.accountService.applyDebit(manager, {
            customerId: job.customerId,
            amount: Number(job.totalCost),
            currency: job.currency,
            sourceType: LedgerSourceType.PROCESSING,
            sourceId: job.id,
            description: this.processingDescription(
              plate,
              Number(job.quantityValue),
              job.billingUnit,
              job.note,
              job.title,
              job,
            ),
            occurredAt: completionDate,
          });
          job.isBilled = true;
        }
        // Tamamlanma tarihini damgala (kullanıcı seçtiyse o tarih, yoksa "şimdi").
        job.completedAt = completionDate;
      } else if (status === ProcessingStatus.CANCELLED) {
        if (job.stockConsumed && job.warehouseId) {
          const cw = Number(job.consumedWidthMm) || 0;
          const ch = Number(job.consumedHeightMm) || 0;
          if (cw > 0 || ch > 0) {
            // Tabaka işi: düşülen ekseni (en/boy) geri ekle (best-effort).
            await this.platesService.restoreSheet(
              job.plateId!,
              cw,
              ch,
              manager,
              {
                warehouseId: job.warehouseId,
              },
              { type: "return", refType: "processing_job", refId: job.id, note: "İş iptali" },
            );
            await this.platesService.withdrawOffcuts(manager, job.id);
            job.consumedWidthMm = null;
            job.consumedHeightMm = null;
          } else {
            // Yalnız gerçekten düşen iade edilir; stok yetmediği için hiç düşmediyse 0.
            const refund = Number(job.consumedQuantity) || 0;
            if (refund > 0) {
              await this.platesService.adjustStock(
                job.plateId!,
                job.warehouseId,
                refund,
                await this.consumedOwnerOf(manager, job.id),
                manager,
                false,
                { type: "return", refType: "processing_job", refId: job.id, note: "İş iptali" },
              );
            }
          }
          job.consumedQuantity = 0;
          job.stockConsumed = false;
        }
        if (job.isBilled && !job.inTotal && job.customerId && Number(job.baseTotalCost) > 0) {
          // Borç hangi birimde yazıldıysa (eski dövizli işte TRY) o birimde geri alınır.
          const written = (await this.accountService.sourceCurrency(manager, LedgerSourceType.PROCESSING, job.id)) ?? job.currency;
          await this.accountService.applyCredit(manager, {
            customerId: job.customerId,
            amount: amountFor(written, { amount: Number(job.totalCost), base: Number(job.baseTotalCost) }),
            currency: written,
            sourceType: LedgerSourceType.PROCESSING,
            sourceId: job.id,
            description: `İşleme iptali #${job.id.slice(0, 8)}`,
            occurredAt: ShopContext.now(),
          });
          job.isBilled = false;
          // İş yeniden tamamlanırsa borç yeniden yazılsın (anında faturalanan işte de).
          job.billOnCompletion = true;
        }
      }

      job.status = status;
      return this.settleTotal(manager, await manager.save(job));
    });

    if (alreadyDone.value) return saved;

    // Commit sonrası: kesimden artan parçayı aynı türden KESİK plaka olarak
    // stoğa ekle (sahiplik korunur). Başarısız olursa tamamlama geri alınmaz —
    // yalnızca loglanır (kullanıcı parçayı elle de ekleyebilir).
    const offcut = offcutRef.value;
    if (offcut) {
      const [w, h] = [opts.offcutWidthMm!, opts.offcutHeightMm!];
      const fits = (a: number, b: number) => !!offcut.size && a <= offcut.size.widthMm && b <= offcut.size.heightMm;
      // Yan yazılan ölçü (2440×300) tabakanın yönüne çevrilir; hiç sığmıyorsa tam ebat bağlanmaz.
      const turned = !fits(w, h) && fits(h, w);
      const base = {
        templateId: offcut.templateId,
        name: offcut.name,
        widthMm: w,
        heightMm: h,
        quantityInStock: 1,
        ownerCustomerId: offcut.ownerCustomerId ?? undefined,
        warehouseId: offcut.warehouseId,
        processedAt: trDay(ShopContext.now()),
      };
      // Parçanın hangi işten kaldığı: fire raporu ve iş iptali bu bağı okur.
      const meta = { type: "initial" as const, refType: "processing_job", refId: id, note: "İşten kalan parça" };
      try {
        await this.platesService
          .create({
            ...base,
            ...offcut.kind,
            ...(turned ? { widthMm: h, heightMm: w } : {}),
            ...(turned || fits(w, h) ? { sizeId: offcut.size!.id } : {}),
          }, undefined, meta)
          // Marka/renk gibi bir özellik sonradan silinmişse parça yine de stoğa girsin (türün varsayılanıyla).
          .catch(() => this.platesService.create(base, undefined, meta));
      } catch (err) {
        this.logger.warn(
          `Kalan parça stoğa eklenemedi (iş ${id}): ${(err as Error).message}`,
        );
      }
    }

    // Müşteri bildirimi (üretime başlandı / hazır): commit sonrası olay.
    if (opts.notify !== false) this.events?.emit('job.status-changed', { jobId: saved.id, status });

    return saved;
  }

  /** Toplam fiyatlı teklifin işi değişti: teklifin tek cari hareketi yeniden kurulur. */
  private async settleTotal(manager: EntityManager, job: ProcessingJob): Promise<ProcessingJob> {
    if (!job.inTotal || !job.quoteId) return job;
    const billed = await settleQuoteTotal(manager, this.accountService, job.quoteId);
    job.isBilled = billed && job.status === ProcessingStatus.COMPLETED;
    return job;
  }

  /** Tamamlamanın etkileri (stok düşümü, borç) uygulanmış mı? */
  private effectsApplied(job: ProcessingJob): boolean {
    const billed = job.isBilled || job.inTotal || !job.billOnCompletion || !job.customerId || Number(job.baseTotalCost) <= 0;
    return billed && (job.stockConsumed || !job.warehouseId);
  }

  async findAll(
    query: QueryProcessingJobDto,
  ): Promise<PaginatedResult<ProcessingJob>> {
    // Geçmiş işler QueryBuilder ile sorgulanır: sahibe (müşteri), malzeme
    // TÜRÜNE (kategori) ve serbest metne göre süzme + tarih aralığı desteklenir.
    // (Eager ilişkiler QB'de otomatik yüklenmediğinden açıkça join edilir; tükenip
    // soft-delete olmuş plakanın adı/kategorisi geçmişte de görünsün diye withDeleted.)
    const qb = this.jobsRepo
      .createQueryBuilder("j")
      .withDeleted()
      .leftJoinAndSelect("j.customer", "customer")
      .leftJoinAndSelect("j.plate", "plate")
      .leftJoinAndSelect("plate.template", "template")
      .leftJoinAndSelect("template.category", "category")
      .leftJoinAndSelect("template.defaultSize", "defaultSize")
      // ÖNEMLİ: sayfalama (skip/take) + join ile orderBy, entity PROPERTY adıyla
      // verilmelidir ('processedAt') — ham kolon adı ('processed_at') TypeORM'un
      // select-birleştirmesinde "databaseName of undefined" hatası (500) veriyordu.
      .orderBy("j.processedAt", "DESC")
      // Aynı tarihli işler sayfalar arasında kaymasın.
      .addOrderBy("j.id", "DESC");

    if (query.customerId) {
      qb.andWhere("j.customer_id = :customerId", {
        customerId: query.customerId,
      });
    }
    if (query.plateId) {
      qb.andWhere("j.plate_id = :plateId", { plateId: query.plateId });
    }
    if (query.machineId) {
      qb.andWhere("j.machine_id = :machineId", { machineId: query.machineId });
    }
    if (query.status) {
      qb.andWhere("j.status = :status", { status: query.status });
    }
    if (query.categoryId) {
      qb.andWhere("template.category_id = :categoryId", {
        categoryId: query.categoryId,
      });
    }
    if (query.search) {
      foldedWords(query.search).forEach((word, i) => {
        qb.andWhere(
          `(${sqlFold("plate.name")} LIKE :ps${i} OR ${sqlFold("j.title")} LIKE :ps${i} OR ${sqlFold("template.name")} LIKE :ps${i} OR ${sqlFold("plate.brand")} LIKE :ps${i}
            OR ${sqlFold("plate.color")} LIKE :ps${i} OR ${sqlFold("customer.name")} LIKE :ps${i}
            OR ${sqlFold("customer.company_name")} LIKE :ps${i})`,
          { [`ps${i}`]: `%${word}%` },
        );
      });
    }
    // Tarih aralığı: sınırlar Türkiye gününün başlangıcı/bitişine göre uygulanır (yalnız
    // biri verilse de çalışır). Aksi halde "2026-07-06" UTC gece yarısı sayılıp
    // sınıra yakın işler listeden düşebiliyordu ("tarih filtresi çalışmıyor").
    if (query.from) {
      qb.andWhere("j.processed_at >= :from", {
        from: trDayStartOf(query.from.slice(0, 10)),
      });
    }
    if (query.to) {
      qb.andWhere("j.processed_at <= :to", {
        to: trDayEndOf(query.to.slice(0, 10)),
      });
    }

    const [items, total] = await qb
      .skip(query.skip)
      .take(query.limit)
      .getManyAndCount();
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  /**
   * Kuyruk sırasını kaydeder (sürükle-bırak): verilen işler kendi yerleri arasında dizideki sırayı alır.
   * Ekranda görünmeyen işler (süzgeç, başka grup) yerinde kalır; bilinmeyen kimlikler yok sayılır.
   */
  async reorderQueue(ids: string[]): Promise<{ updated: number }> {
    const shopId = ShopContext.requireShopId();
    return this.dataSource.transaction(async (m) => {
      // Aynı anda iki kişi sürüklerse sırayla işlenir (satır kilidi, sıra değiştikçe birbirini kilitliyordu).
      await m.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`queue-order:${shopId}`]);
      const queue = await m.find(ProcessingJob, {
        select: { id: true, queueOrder: true },
        where: { status: In([ProcessingStatus.PENDING, ProcessingStatus.IN_PROGRESS]) },
        order: { queueOrder: { direction: "ASC", nulls: "LAST" }, processedAt: "ASC", createdAt: "ASC", id: "ASC" },
        loadEagerRelations: false,
      });
      const next = placeInSlots(queue.map((j) => j.id), ids);
      const before = new Map(queue.map((j) => [j.id, j.queueOrder]));
      const changed = next.map((id, i) => ({ id, i })).filter(({ id, i }) => before.get(id) !== i);
      if (changed.length) {
        await m.query(
          `UPDATE processing_jobs j SET queue_order = v.ord, updated_at = now()
             FROM unnest($1::uuid[], $2::int[]) AS v(id, ord) WHERE j.id = v.id AND j.shop_id = $3`,
          [changed.map((c) => c.id), changed.map((c) => c.i), shopId],
        );
      }
      const known = new Set(next);
      return { updated: new Set(ids.filter((id) => known.has(id))).size };
    });
  }

  /**
   * Üretim kuyruğu: aktif (PENDING/IN_PROGRESS) işleri makineye göre gruplar.
   * `status` verilirse o duruma filtreler; `machineId` ile tek makine.
   */
  async queue(query: QueryProcessingJobDto): Promise<ProcessingQueueGroup[]> {
    const statuses = query.status
      ? [query.status]
      : [ProcessingStatus.PENDING, ProcessingStatus.IN_PROGRESS];

    const qb = this.jobsRepo
      .createQueryBuilder("j")
      // withDeleted: tabaka tükenip soft-delete olsa bile plaka adı görünsün
      // (aksi halde tamamlanan/bekleyen işin adı "—" oluyordu).
      .withDeleted()
      .leftJoinAndSelect("j.machine", "machine")
      .leftJoinAndSelect("j.plate", "plate")
      // Kategori (malzeme türü) kuyruk gruplamasında görünsün — QueryBuilder
      // eager ilişkileri otomatik yüklemez. defaultSize: kalan ebadın standart
      // tabakadan küçük olduğunu vurgulamak için.
      .leftJoinAndSelect("plate.template", "template")
      .leftJoinAndSelect("template.category", "category")
      .leftJoinAndSelect("template.defaultSize", "defaultSize")
      .leftJoinAndSelect("j.customer", "customer")
      .where("j.status IN (:...statuses)", { statuses })
      .andWhere("j.deleted_at IS NULL")
      // Elle verilen sıra önce (sürükle-bırak); sırası olmayanlar giriş zamanına göre sonda.
      .orderBy("j.queue_order", "ASC", "NULLS LAST")
      .addOrderBy("j.processed_at", "ASC")
      .addOrderBy("j.created_at", "ASC")
      .addOrderBy("j.id", "ASC");
    if (query.machineId) {
      qb.andWhere("j.machine_id = :machineId", { machineId: query.machineId });
    }
    // #4 Malzeme türüne, sahibe (müşteri) ve serbest metne göre filtreleme.
    if (query.categoryId) {
      qb.andWhere("template.category_id = :categoryId", {
        categoryId: query.categoryId,
      });
    }
    if (query.customerId) {
      qb.andWhere("j.customer_id = :customerId", {
        customerId: query.customerId,
      });
    }
    if (query.search) {
      foldedWords(query.search).forEach((word, i) => {
        qb.andWhere(
          `(${sqlFold("plate.name")} LIKE :ps${i} OR ${sqlFold("j.title")} LIKE :ps${i} OR ${sqlFold("template.name")} LIKE :ps${i} OR ${sqlFold("plate.brand")} LIKE :ps${i}
            OR ${sqlFold("plate.color")} LIKE :ps${i} OR ${sqlFold("customer.name")} LIKE :ps${i}
            OR ${sqlFold("customer.company_name")} LIKE :ps${i})`,
          { [`ps${i}`]: `%${word}%` },
        );
      });
    }
    const jobs = await qb.getMany();

    const groups = new Map<string, ProcessingQueueGroup>();
    for (const job of jobs) {
      const key = job.machineId ?? "unassigned";
      if (!groups.has(key)) {
        groups.set(key, {
          machineId: job.machineId ?? null,
          machineName: job.machine?.name ?? "Atanmamış",
          jobs: [],
        });
      }
      groups.get(key)!.jobs.push(job);
    }
    return Array.from(groups.values());
  }

  /**
   * Kuyruktaki (PENDING/IN_PROGRESS) iş sayısı — menüdeki rozet tüm kuyruğu
   * indirmeden sayıyı alır.
   */
  async queueCount(): Promise<{ count: number }> {
    const count = await this.jobsRepo
      .createQueryBuilder("j")
      .where("j.status IN (:...statuses)", {
        statuses: [ProcessingStatus.PENDING, ProcessingStatus.IN_PROGRESS],
      })
      .getCount();
    return { count };
  }

  /**
   * Kuyruktaki işlerin plaka kimlikleri (tekrarsız) — teklif formu "bu
   * malzeme zaten kuyrukta" uyarısı için yalnız bunu ister.
   */
  async queuePlateIds(): Promise<string[]> {
    const rows = await this.jobsRepo
      .createQueryBuilder("j")
      .select("DISTINCT j.plate_id", "plateId")
      .where("j.status IN (:...statuses)", {
        statuses: [ProcessingStatus.PENDING, ProcessingStatus.IN_PROGRESS],
      })
      .getRawMany<{ plateId: string }>();
    return rows.map((r) => r.plateId);
  }

  async findOne(id: string): Promise<ProcessingJob> {
    const job = await this.jobsRepo.findOne({
      where: { id },
      // müşteri ve makine iş föyünde (telefondan başla/bitir) görünür
      relations: { customer: true, machine: true },
      withDeleted: true, // tükenmiş plakanın adı fiş/PDF'te de görünsün
    });
    if (!job) {
      throw new NotFoundException("İşleme kaydı bulunamadı.");
    }
    return job;
  }

  /**
   * İşleme kaydının düzenlenebilir alanlarını günceller: işlenme/tamamlanma
   * tarihleri, söz verilen gün ve not. Tutar/stok/faturalama bu uçtan değiştirilmez.
   */
  async update(
    id: string,
    dto: { processedAt?: string; completedAt?: string; promisedDate?: string | null; estimatedMinutes?: number | null; note?: string },
  ): Promise<ProcessingJob> {
    return stockTransaction(this.dataSource, async (manager) => {
      const job = await manager.findOne(ProcessingJob, {
        where: { id },
        withDeleted: true,
        loadEagerRelations: false,
        // Aynı anda "Tamamla"ya basılırsa eski durum geri yazılmasın.
        lock: { mode: "for_no_key_update" },
      });
      if (!job) {
        throw new NotFoundException("İşleme kaydı bulunamadı.");
      }
      if (dto.processedAt !== undefined) {
        job.processedAt = new Date(dto.processedAt);
      }
      if (dto.completedAt !== undefined) {
        job.completedAt = dto.completedAt ? new Date(dto.completedAt) : null;
      }
      if (dto.promisedDate !== undefined) {
        job.promisedDate = dto.promisedDate || null;
      }
      if (dto.estimatedMinutes !== undefined) {
        job.estimatedMinutes = dto.estimatedMinutes;
      }
      if (dto.note !== undefined) {
        job.note = dto.note;
      }
      const saved = await manager.save(job);

      // #1 Ekstre yansıması: işleme faturalanmışsa, bağlı cari hareketin
      // tarihini (ve sırasını) düzenlenen tarihe taşı; bakiyeleri yeniden
      // hesapla ki ekstre geçmiş işlemeyi güncel göster
      if (job.inTotal) return this.settleTotal(manager, saved);
      if (job.isBilled && job.customerId) {
        const ledgerDate = job.completedAt ?? job.processedAt;
        await this.accountService.updateBySource(
          manager,
          LedgerSourceType.PROCESSING,
          job.id,
          { occurredAt: ledgerDate },
        );
        await this.accountService.recomputeBalances(manager, job.customerId);
      }
      return saved;
    });
  }

  /**
   * Geçmiş işlerin toplu düzenlemesi (tarih/not). Her iş kendi transaction'ında
   * güncellenir; biri bulunamazsa diğerleri yine uygulanır ve sonuç sayılır.
   * `sameDay`: tamamlanma tarihi işlenme tarihine eşitlenir (geriye dönük
   * girişte "işlendiği gün tamamlandı").
   */
  async bulkUpdate(dto: {
    ids: string[];
    processedAt?: string;
    completedAt?: string;
    sameDay?: boolean;
    note?: string;
  }): Promise<{ updated: number; failed: { id: string; reason: string }[] }> {
    let updated = 0;
    const failed: { id: string; reason: string }[] = [];
    for (const id of [...new Set(dto.ids)]) {
      try {
        const patch: { processedAt?: string; completedAt?: string; note?: string } = {};
        if (dto.processedAt) patch.processedAt = dto.processedAt;
        if (dto.completedAt && !dto.sameDay) patch.completedAt = dto.completedAt;
        if (dto.note !== undefined) patch.note = dto.note;
        if (dto.sameDay) {
          // Yeni işlenme tarihi verilmişse o, yoksa işin kendi işlenme tarihi.
          const day =
            dto.processedAt ?? (await this.findOne(id)).processedAt.toISOString();
          patch.processedAt = day;
          patch.completedAt = day;
        }
        if (!Object.keys(patch).length) continue;
        await this.update(id, patch);
        updated++;
      } catch (e) {
        failed.push({
          id,
          reason: e instanceof Error ? e.message : 'Güncellenemedi.',
        });
      }
    }
    return { updated, failed };
  }

  /**
   * #2 Geçmiş bir işleme kaydını TAMAMEN siler:
   *  - tüketilen stoğu iade eder (tabaka boyu / adet),
   *  - bağlı cari hareketini defterden kaldırır (ekstreden düşer),
   *  - müşteri bakiyesini yeniden hesaplar,
   *  - işi fiziksel olarak siler (hard delete) — geçmişte de görünmez.
   */
  async remove(id: string): Promise<void> {
    await stockTransaction(this.dataSource, async (manager) => {
      const job = await manager.findOne(ProcessingJob, {
        where: { id },
        withDeleted: true,
        loadEagerRelations: false,
        lock: { mode: "for_no_key_update" },
      });
      if (!job) {
        throw new NotFoundException("İşleme kaydı bulunamadı.");
      }
      const customerId = job.customerId;
      await this.reverseJobEffects(manager, job);
      await this.removeFieldRecords(manager, [job.id]);
      await manager.delete(ProcessingJob, { id: job.id });
      await this.settleTotal(manager, job);
      // Cari hareketi kaldırıldıysa bakiyeyi yeniden hesapla (ekstreden düşsün).
      if (customerId) {
        await this.accountService.recomputeBalances(manager, customerId);
      }
    });
  }

  /**
   * Bir işin etkilerini geri alır (silme/teklif iptali için ortak):
   *  - STOK İADE EDİLİR: iş için fiilen tüketilen stok, tüketildiği biçimde
   *    (tabaka ekseni en/boy ya da adet) geri eklenir — iptal (CANCELLED) yolundaki
   *    mantıkla aynı. Böylece teklif/iş silinince malzeme stoğa döner.
   *  - Cari hareket defterden kaldırılır → borç ekstreden düşer.
   * Cari bakiyeyi YENİDEN HESAPLAMAZ — çağıran yapar.
   */
  private async reverseJobEffects(
    manager: EntityManager,
    job: ProcessingJob,
  ): Promise<void> {
    if (job.stockConsumed && job.warehouseId) {
      const cw = Number(job.consumedWidthMm) || 0;
      const ch = Number(job.consumedHeightMm) || 0;
      if (cw > 0 || ch > 0) {
        // Tabaka işi: düşülen ekseni (en/boy) tabakaya geri ekle.
        await this.platesService.restoreSheet(job.plateId!, cw, ch, manager, {
          warehouseId: job.warehouseId,
        }, { type: "return", refType: "processing_job", refId: job.id, note: "İş silindi" });
        await this.platesService.withdrawOffcuts(manager, job.id);
      } else {
        // Adet/metre işi: fiilen düşülen miktarı düştüğü yere (işletme ya da müşteri malı) geri ekle.
        const refund = Number(job.consumedQuantity) || 0;
        if (refund > 0) {
          await this.platesService.adjustStock(
            job.plateId!,
            job.warehouseId,
            refund,
            await this.consumedOwnerOf(manager, job.id),
            manager,
            false,
            { type: "return", refType: "processing_job", refId: job.id, note: "İş iptali" },
          );
        }
      }
      job.consumedWidthMm = null;
      job.consumedHeightMm = null;
      job.consumedQuantity = 0;
      job.stockConsumed = false;
    }
    if (job.customerId) {
      await this.accountService.removeBySource(
        manager,
        LedgerSourceType.PROCESSING,
        job.id,
      );
    }
  }

  /** Silinen işin bekleyen randevusu iptal edilir (takvimde kalmasın), dosyaları ve provaları silinir. */
  private async removeFieldRecords(manager: EntityManager, jobIds: string[]): Promise<void> {
    await manager.update(FieldAppointment, { jobId: In(jobIds), status: "planned" }, { status: "cancelled" });
    await manager.softDelete(FieldAttachment, { jobId: In(jobIds) });
    await manager.softDelete(FieldProof, { jobId: In(jobIds) });
  }

  /**
   * #2 Bir teklife ait tüm işleme kayıtlarını siler (teklif silinirken çağrılır).
   * Stok iade + cari hareket kaldırma + bakiye yeniden hesaplama içerir.
   */
  async removeByQuote(manager: EntityManager, quoteId: string): Promise<void> {
    const jobs = await manager.find(ProcessingJob, {
      where: { quoteId },
      withDeleted: true,
      loadEagerRelations: false,
    });
    const affectedCustomers = new Set<string>();
    for (const job of jobs) {
      await this.reverseJobEffects(manager, job);
      if (job.customerId) affectedCustomers.add(job.customerId);
    }
    if (jobs.length > 0) {
      await this.removeFieldRecords(manager, jobs.map((j) => j.id));
      await manager.delete(ProcessingJob, { id: In(jobs.map((j) => j.id)) });
    }
    for (const customerId of affectedCustomers) {
      await this.accountService.recomputeBalances(manager, customerId);
    }
  }

  /**
   * Faturalanan ölçü miktarını birime göre hesaplar; saklanan en/boy/uzunluğu döner.
   */
  private computeQuantity(
    billingUnit: MeasurementType,
    dto: CreateProcessingJobDto,
    plate: MaterialPlate,
    quantity: number,
    minMinutes = 0,
  ): {
    quantityValue: number;
    widthMm?: number | null;
    heightMm?: number | null;
    lengthM?: number | null;
    durationMinutes?: number | null;
  } {
    const isTime = billingUnit === MeasurementType.TIME;
    // m²'de ebat verilmezse tabakanın tamamı; süreyle işte ebat yalnız
    // kullanılan parçadır (stoktan düşülecek), verilmezse boş kalır.
    const widthMm =
      billingUnit === MeasurementType.AREA
        ? (dto.widthMm ?? plate.widthMm ?? null)
        : isTime
          ? (dto.widthMm ?? null)
          : null;
    const heightMm =
      billingUnit === MeasurementType.AREA
        ? (dto.heightMm ?? plate.heightMm ?? null)
        : isTime
          ? (dto.heightMm ?? null)
          : null;
    const durationMinutes = isTime
      ? billedMinutes(dto.durationMinutes, minMinutes)
      : null;
    const quantityValue = computeQuantityValue({
      billingUnit,
      quantity,
      widthMm,
      heightMm,
      lengthMeters: dto.lengthMeters,
      durationMinutes,
    });
    return {
      quantityValue,
      widthMm,
      heightMm,
      lengthM:
        billingUnit === MeasurementType.LENGTH
          ? (dto.lengthMeters ?? null)
          : null,
      durationMinutes,
    };
  }

  /** Birim fiyatı öncelik sırasına göre belirler: override > şablon > varsayılan. */
  private async resolveRate(dto: CreateProcessingJobDto): Promise<number> {
    if (dto.overrideRatePerUnit != null) {
      return dto.overrideRatePerUnit;
    }
    if (dto.ratePresetId) {
      const preset = await this.ratesService.findOne(dto.ratePresetId);
      return Number(preset.ratePerUnit);
    }
    const fallback = await this.ratesService.findDefault();
    return fallback
      ? Number(fallback.ratePerUnit)
      : this.business.defaultRatePerM2;
  }

  /**
   * Cari ekstre için işleme açıklaması: malzeme TÜRÜ (Pleksi/Kompozit…) + plaka
   * adı + ölçü, varsa not (teklif notu dahil). Örn.
   * "İşleme (Pleksi): Şeffaf Levha 1,5 m² — Teklif TKF-2026-0001: ivedi".
   */
  private processingDescription(
    plate: {
      name?: string;
      template?: { category?: { name?: string } };
      usedName?: (used: UsedSize) => string;
    } | null,
    quantityValue: number,
    billingUnit: MeasurementType,
    note?: string | null,
    title?: string | null,
    used?: { widthMm?: number | string | null; heightMm?: number | string | null } | null,
  ): string {
    const type = plate?.template?.category?.name;
    const head = title && !plate ? "Hizmet: " : type ? `İşleme (${type}): ` : "İşleme: ";
    // Malzeme adı işlenen (kullanılan) ebatla: 150×300 tabakanın 150×120'si işlendiyse 150×120.
    const sized =
      plate?.usedName && used ? plate.usedName({ widthMm: used.widthMm, heightMm: used.heightMm, unit: billingUnit }) : null;
    const name = title && !plate ? title : sized ?? plate?.name ?? "Malzeme";
    const fmt = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 });
    const noteStr = note?.trim() ? ` — ${note.trim()}` : "";
    // Süreyle işte saat yerine dakika okunur: "30 dk".
    const measure =
      billingUnit === MeasurementType.TIME
        ? `${fmt.format(quantityValue * 60)} dk`
        : `${fmt.format(quantityValue)} ${this.unitLabel(billingUnit)}`;
    return `${head}${name} ${measure}${noteStr}`;
  }

  private unitLabel(unit: MeasurementType): string {
    switch (unit) {
      case MeasurementType.TIME:
        return "saat";
      case MeasurementType.AREA:
        return "m²";
      case MeasurementType.LENGTH:
        return "m";
      case MeasurementType.WEIGHT:
        return "kg";
      default:
        return "adet";
    }
  }
}
