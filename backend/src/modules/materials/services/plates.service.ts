import { stockTransaction } from '../../../common/shop/stock-transaction';
import { definedFields } from "../../../common/utils/defined-fields.util";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { InjectRepository } from "@nestjs/typeorm";
import {
  Brackets,
  DataSource,
  EntityManager,
  In,
  IsNull, LessThan,
  Repository,
} from "typeorm";
import {
  buildPaginatedResult,
  PaginatedResult,
} from "../../../common/dto/paginated-result";
import { totalAreaM2 } from "../../../common/utils/area.util";
import {
  MeasurementType,
  defaultUnitForMeasurement,
} from "../../../common/enums/measurement-type.enum";
import { WarehousesService } from "../../warehouses/warehouses.service";
import { MaterialPlate } from "../entities/material-plate.entity";
import { StockLevel } from "../entities/stock-level.entity";
import { MovementMeta, recordMovement } from "../../stock/stock-ledger";
import { StockMovement } from "../../stock/entities/stock-movement.entity";
import { CreatePlateDto } from "../dto/create-plate.dto";
import { UpdatePlateDto } from "../dto/update-plate.dto";
import { QueryPlateDto } from "../dto/query-plate.dto";
import { spreadReorderLevel } from "../low-stock.util";
import { MaterialTemplate } from "../entities/material-template.entity";
import { normalizeName } from "../catalog-key.util";
import { MaterialTemplatesService } from "./material-templates.service";
import { MaterialBrandsService } from "./material-brands.service";
import { MaterialColorsService } from "./material-colors.service";
import { MaterialSizesService } from "./material-sizes.service";
import { MaterialThicknessesService } from "./material-thicknesses.service";
import { CustomersService } from "../../customers/services/customers.service";
import { DepletePlateDto } from "../dto/deplete-plate.dto";
import { TransferOwnershipDto } from "../dto/transfer-ownership.dto";
import { ShopContext } from "../../../common/shop/shop-context";
import { foldTr, sqlFold } from "../../../common/utils/search.util";
import { allocatePlateSkus, assertSheetCount } from "../plate-sku.util";
import { LimitsService } from "../../licensing/limits.service";
import { trDay } from '../../../common/utils/tr-day.util';

@Injectable()
export class PlatesService {
  private readonly defaultWarehouseCode: string;

  constructor(
    @InjectRepository(MaterialPlate)
    private readonly platesRepo: Repository<MaterialPlate>,
    @InjectRepository(StockLevel)
    private readonly stockLevelsRepo: Repository<StockLevel>,
    private readonly templatesService: MaterialTemplatesService,
    private readonly warehousesService: WarehousesService,
    private readonly brandsService: MaterialBrandsService,
    private readonly colorsService: MaterialColorsService,
    private readonly sizesService: MaterialSizesService,
    private readonly thicknessesService: MaterialThicknessesService,
    private readonly customersService: CustomersService,
    private readonly eventEmitter: EventEmitter2,
    private readonly dataSource: DataSource,
    configService: ConfigService,
    @Optional() private readonly limits?: LimitsService,
  ) {
    this.defaultWarehouseCode =
      configService.get<string>("business.defaultWarehouseCode") ?? "MERKEZ";
  }

  /**
   * Stok kalemi oluşturur. Verilmeyen alanlar şablondan miras alınır.
   * Ölçüm tipi AREA ise en/boy zorunludur; rulo/şerit (LENGTH) gibi tiplerde
   * boyutlar opsiyoneldir. Açılış stoğu verilirse ilgili depoya işletme stoğu
   * olarak (StockLevel) atomik biçimde yazılır.
   */
  async create(
    dto: CreatePlateDto,
    outer?: EntityManager,
    /** İlk girişin hareket nedeni (verilmezse "ilk giriş"). */
    meta?: MovementMeta,
  ): Promise<MaterialPlate> {
    const ids = await this.createSheets(dto, outer, meta);
    return (outer ?? this.dataSource.manager).findOneOrFail(MaterialPlate, {
      where: { id: ids[0] },
    });
  }

  /**
   * `create` ile aynı; açılan TÜM kayıtların kimliklerini döner (tabakada
   * "5 adet" → 5 kimlik).
   */
  async createSheets(
    dto: CreatePlateDto,
    outer?: EntityManager,
    meta?: MovementMeta,
  ): Promise<string[]> {
    const template = await this.templatesService.findOne(dto.templateId);
    const measurementType =
      dto.measurementType ?? template.measurementType ?? MeasurementType.AREA;
    const unitOfMeasure =
      dto.unitOfMeasure ?? defaultUnitForMeasurement(measurementType);

    const brandId = dto.brandId ?? template.defaultBrandId ?? null;
    const colorId = dto.colorId ?? template.defaultColorId ?? null;
    const sizeId = dto.sizeId ?? template.defaultSizeId ?? null;
    const thicknessId = dto.thicknessId ?? template.defaultThicknessId ?? null;

    const [brand, color, size, thickness] = await Promise.all([
      brandId === template.defaultBrandId
        ? Promise.resolve(template.defaultBrand ?? null)
        : this.resolveCatalogRef(
            this.brandsService,
            brandId,
            template.categoryId,
            "marka",
          ),
      colorId === template.defaultColorId
        ? Promise.resolve(template.defaultColor ?? null)
        : this.resolveCatalogRef(
            this.colorsService,
            colorId,
            template.categoryId,
            "renk",
          ),
      sizeId === template.defaultSizeId
        ? Promise.resolve(template.defaultSize ?? null)
        : this.resolveCatalogRef(
            this.sizesService,
            sizeId,
            template.categoryId,
            "ebat",
          ),
      thicknessId === template.defaultThicknessId
        ? Promise.resolve(template.defaultThickness ?? null)
        : this.resolveCatalogRef(
            this.thicknessesService,
            thicknessId,
            template.categoryId,
            "kalınlık",
          ),
    ]);

    // Standart tabaka ebadı (şablon/katalog). Kalan (kesilmiş) ebat bunu aşamaz.
    const standardWidthMm = size?.widthMm ?? null;
    const standardHeightMm = size?.heightMm ?? null;

    // Kalan (güncel) ebat: verilmezse standart tabaka ebadından miras alınır.
    const widthMm = dto.widthMm ?? standardWidthMm;
    const heightMm = dto.heightMm ?? standardHeightMm;
    const thicknessMm = thickness?.valueMm ?? null;

    this.assertRemainingWithinSheet(
      widthMm,
      heightMm,
      standardWidthMm,
      standardHeightMm,
    );

    if (measurementType === MeasurementType.AREA) {
      if (widthMm == null || heightMm == null) {
        throw new BadRequestException(
          "Tabaka (AREA) malzemede en ve boy, kalemde veya şablon varsayılanlarında tanımlı olmalıdır.",
        );
      }
    }

    // Konsinye sahibi verildiyse müşterinin varlığını doğrula (yoksa NotFound).
    const ownerCustomerId = dto.ownerCustomerId ?? null;
    if (ownerCustomerId) {
      await this.customersService.findOne(ownerCustomerId);
    }

    const addedAt = dto.addedAt ?? trDay(ShopContext.now());
    const initialQty = dto.quantityInStock ?? 0;
    // TABAKA (AREA): bir kayıt = bir fiziksel tabaka (kesimler kaydın en/boyunu
    // düşürür). "5 adet" girilirse 5 AYRI tabaka kaydı açılır; yoksa tek satış
    // bütün partiyi silerdi. Dönen kayıt ilk tabakadır.
    const sheets =
      measurementType === MeasurementType.AREA && initialQty > 1
        ? Math.floor(initialQty)
        : 1;
    assertSheetCount(sheets);

    // `outer`: çağıranın transaction'ı (ör. satın alma) — kayıtlar onunla birlikte
    // yazılır ya da geri alınır.
    const run = async (manager: EntityManager) => {
      // Stok kalemi limiti: ana dükkân kilitlenir, sayım bu işlemde yapılır (tabakada her tabaka bir kalem).
      await this.limits?.assertCanAdd(ShopContext.requireShopId(), "stock", sheets, manager);
      let warehouseId: string | null = null;
      const ids: string[] = [];
      // Stok kodu tabaka başına benzersizdir; hepsi TEK sayaç güncellemesiyle ayrılır (TÜR-000123). Elle verilmez.
      const skus = await allocatePlateSkus(manager, ShopContext.requireShopId(), template.category?.code, sheets);
      for (let i = 0; i < sheets; i++) {
        const plateSku = skus[i];
        const plate = manager.create(MaterialPlate, {
          templateId: template.id,
          measurementType,
          unitOfMeasure,
          sku: plateSku,
          brand: brand?.name,
          brandId: brand?.id ?? null,
          color: color?.name,
          colorCode: color?.code,
          colorId: color?.id ?? null,
          variant: dto.variant ?? template.defaultVariant,
          widthMm,
          heightMm,
          sizeId: size?.id ?? null,
          thicknessMm,
          thicknessId: thickness?.id ?? null,
          attributes: {
            ...template.defaultAttributes,
            ...(dto.attributes ?? {}),
          },
          quantityInStock: 0,
          reorderLevel: dto.reorderLevel,
          addedAt,
          processedAt: dto.processedAt ?? null,
          // Satış fiyatı önerisi için perakende fiyat ve (varsa) özel kâr yüzdesi.
          retailPrice: dto.retailPrice ?? null,
          retailCurrency: (dto.retailCurrency ?? "TRY").toUpperCase(),
          markupPercent: dto.markupPercent ?? null,
        });
        const saved = await manager.save(plate);
        ids.push(saved.id);

        if (initialQty > 0) {
          if (!warehouseId) {
            warehouseId = (
              dto.warehouseId
                ? await this.warehousesService.findOne(dto.warehouseId, manager)
                : await this.warehousesService.resolveDefault(
                    this.defaultWarehouseCode,
                    manager,
                  )
            ).id;
          }
          await this.adjustStock(
            saved.id,
            warehouseId,
            sheets > 1 ? 1 : initialQty,
            ownerCustomerId,
            manager,
            false,
            meta ?? { type: "initial" },
          );
        }
      }
      return ids;
    };
    return outer ? run(outer) : stockTransaction(this.dataSource, run);
  }

  /**
   * Gelişmiş filtreleme: kategori, ölçüm tipi, marka, renk, depo, konsinye sahibi
   * ve stok durumu + serbest arama. Liste sayfalanır.
   */
  async findAll(query: QueryPlateDto): Promise<PaginatedResult<MaterialPlate>> {
    const qb = this.platesRepo
      .createQueryBuilder("plate")
      .leftJoinAndSelect("plate.template", "template")
      // Kategori adı listede/gruplamada ve teklif seçicisinde görünsün
      // (QueryBuilder eager ilişkileri otomatik yüklemez).
      .leftJoinAndSelect("template.category", "category")
      .leftJoinAndSelect("template.defaultSize", "defaultSize");

    // Depo/sahip filtresi için stok seviyelerine join.
    if (query.warehouseId || query.ownerCustomerId || query.owner) {
      qb.innerJoin(
        StockLevel,
        "sl",
        "sl.plate_id = plate.id AND sl.deleted_at IS NULL",
      );
      if (query.warehouseId) {
        qb.andWhere("sl.warehouse_id = :warehouseId", {
          warehouseId: query.warehouseId,
        });
      }
      if (query.ownerCustomerId) {
        qb.andWhere("sl.owner_customer_id = :ownerCustomerId", {
          ownerCustomerId: query.ownerCustomerId,
        });
      }
      if (query.owner === "business") {
        qb.andWhere("sl.owner_customer_id IS NULL");
      } else if (query.owner === "customer") {
        qb.andWhere("sl.owner_customer_id IS NOT NULL");
      }
      qb.andWhere("sl.quantity > 0").distinct(true);
    }

    if (query.from) {
      qb.andWhere("plate.added_at >= :from", { from: query.from });
    }
    if (query.to) {
      qb.andWhere("plate.added_at <= :to", { to: query.to });
    }

    if (query.templateId) {
      qb.andWhere("plate.template_id = :templateId", {
        templateId: query.templateId,
      });
    }
    if (query.categoryId) {
      qb.andWhere("template.category_id = :categoryId", {
        categoryId: query.categoryId,
      });
    }
    if (query.measurementType) {
      qb.andWhere("plate.measurement_type = :mt", {
        mt: query.measurementType,
      });
    }
    if (query.brand) {
      qb.andWhere("plate.brand ILIKE :brand", { brand: `%${query.brand}%` });
    }
    if (query.color) {
      qb.andWhere("plate.color ILIKE :color", { color: `%${query.color}%` });
    }
    if (query.inStock) {
      qb.andWhere("plate.quantity_in_stock > 0");
    }
    // Alıcının kendi (stoktaki) malzemelerini hariç tut — kişiye kendi malını
    // satış kalemi olarak eklemeyi engeller.
    if (query.excludeOwnerCustomerId) {
      qb.andWhere(
        `NOT EXISTS (SELECT 1 FROM stock_levels sx
                      WHERE sx.plate_id = plate.id
                        AND sx.owner_customer_id = :exclOwner
                        AND sx.quantity > 0
                        AND sx.deleted_at IS NULL)`,
        { exclOwner: query.excludeOwnerCustomerId },
      );
    }
    if (query.thicknessMm != null) {
      qb.andWhere(
        "ROUND(plate.thickness_mm::numeric, 2) = ROUND(CAST(:thk AS numeric), 2)",
        {
          thk: query.thicknessMm,
        },
      );
    }
    if (query.colorId) {
      qb.andWhere(
        "(plate.color_id = :colorId OR (plate.color_id IS NULL AND template.default_color_id = :colorId))",
        { colorId: query.colorId },
      );
    }
    if (query.sizeId) {
      qb.andWhere(
        "(plate.size_id = :sizeId OR (plate.size_id IS NULL AND template.default_size_id = :sizeId))",
        { sizeId: query.sizeId },
      );
    }
    // Arama sözcüklere bölünür; her sözcük ad, stok kodu, renk kodu, marka,
    // renk, alt tür, ürün türü (kategori) ya da konsinye sahibinin adından
    // birinde geçmeli (sıra fark etmez: "beyaz 2,8", "ahmet pleksi"). Seçiciler
    // aramayı sunucuya bıraktığı için arayüzdeki eski yerel aramanın
    // kapsadığı tür/sahip adı da burada aranır.
    // Türkçe harf fark etmez: iki taraf da katlanır ("seffaf" → "Şeffaf"), ve
    // "işletme" yazmak işletmenin kendi stoğunu bulur (eski yerel aramadaki gibi).
    searchTokens(query.search).forEach((token, i) => {
      const param = `s${i}`;
      const folded = foldTr(token);
      qb.andWhere(
        new Brackets((w) => {
          for (const col of [
            "sku",
            "color_code",
            "brand",
            "color",
            "variant",
          ]) {
            w.orWhere(`${sqlFold(`plate.${col}`)} LIKE :${param}`, {
              [param]: `%${folded}%`,
            });
          }
          w.orWhere(`${sqlFold("category.name")} LIKE :${param}`);
          // Ad artık satıra yazılmadığı için (türetilir) onun içindeki bilgiler doğrudan aranır:
          // ürün türü adı ve sayılar (kalınlık "2,8", ebat "1220"; ondalık virgül nokta sayılır).
          w.orWhere(`${sqlFold("template.name")} LIKE :${param}`);
          if (/\d/.test(folded)) {
            const num = `${param}n`;
            const numeric = folded.replace(",", ".");
            for (const col of [
              "plate.thickness_mm",
              "plate.width_mm",
              "plate.height_mm",
              '"defaultSize".width_mm',
              '"defaultSize".height_mm',
            ]) {
              w.orWhere(`${col}::text LIKE :${num}`, { [num]: `%${numeric}%` });
            }
          }
          w.orWhere(
            `EXISTS (SELECT 1 FROM stock_levels so
                       JOIN customers co ON co.id = so.owner_customer_id
                      WHERE so.plate_id = plate.id AND so.quantity > 0
                        AND so.deleted_at IS NULL AND ${sqlFold("co.name")} LIKE :${param})`,
          );
          if (folded.length >= 3 && "isletme".startsWith(folded)) {
            // işletmenin kendi stoğu kalemin üzerinde tutulur (sahip rozetiyle aynı)
            w.orWhere("plate.quantity_in_stock > 0");
          }
        }),
      );
    });

    // Sıra: tür → marka → renk → kalınlık (ad bu alanlardan üretilir).
    qb.orderBy("category.name", "ASC")
      .addOrderBy("plate.brand", "ASC")
      .addOrderBy("plate.color", "ASC")
      .addOrderBy("plate.thicknessMm", "ASC")
      .addOrderBy("plate.id", "ASC")
      .skip(query.skip)
      .take(query.limit);

    const [items, total] = await qb.getManyAndCount();
    await Promise.all([this.attachOwners(items), this.attachOrigins(items)]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  /**
   * Başka dükkândan alınmış kalemlere kökenini ekler (`origin`): hangi
   * dükkândan, hangi belgeyle, ne zaman. Stok listesinde rozet olarak görünür.
   * Belge iki dükkâna ait olduğundan tablo dükkâna süzülmez; kalem kimlikleri
   * zaten bu dükkânın kalemleridir.
   */
  private async attachOrigins(plates: MaterialPlate[]): Promise<void> {
    if (!plates.length) return;
    const rows: {
      plate_id: string;
      transfer_id: string;
      transfer_no: string;
      transfer_date: Date;
      from_shop: string;
    }[] = await this.dataSource.query(
      `SELECT i.target_plate_id AS plate_id, t.id AS transfer_id, t.transfer_no,
              t.transfer_date, s.name AS from_shop
         FROM shop_transfer_items i
         JOIN shop_transfers t ON t.id = i.transfer_id AND t.status = 'completed'
                              AND t.deleted_at IS NULL
         JOIN shops s ON s.id = t.from_shop_id
        WHERE i.target_plate_id = ANY($1) AND i.deleted_at IS NULL`,
      [plates.map((p) => p.id)],
    );
    const byPlate = new Map(rows.map((r) => [r.plate_id, r]));
    for (const plate of plates) {
      const r = byPlate.get(plate.id);
      if (!r) continue;
      (plate as MaterialPlate & { origin?: unknown }).origin = {
        transferId: r.transfer_id,
        transferNo: r.transfer_no,
        transferDate: r.transfer_date,
        fromShopName: r.from_shop,
      };
    }
  }

  /**
   * Her plakaya güncel sahip(ler)ini ekler (dinamik): işletme stoğu varsa
   * "İşletme", konsinye seviyeleri varsa o müşterilerin adları. Liste/başlıkta
   * "kimin nesi" görünmesi için kullanılır. Adların yanında müşteri id'leri de
   * (`ownerCustomerIds`) taşınır — satış kaleminde sahibin otomatik seçilmesi
   * için arayüzün kimliğe ihtiyacı var.
   */
  private async attachOwners(plates: MaterialPlate[]): Promise<void> {
    if (!plates.length) return;
    const ids = plates.map((p) => p.id);
    const rows: {
      plate_id: string;
      owner_customer_id: string;
      name: string;
    }[] = await this.dataSource.query(
      `SELECT DISTINCT sl.plate_id, sl.owner_customer_id, c.name
         FROM stock_levels sl
         JOIN customers c ON c.id = sl.owner_customer_id
        WHERE sl.plate_id = ANY($1)
          AND sl.shop_id = $2
          AND sl.owner_customer_id IS NOT NULL
          AND sl.quantity > 0
          AND sl.deleted_at IS NULL`,
      [ids, ShopContext.requireShopId()],
    );
    const consignByPlate = new Map<string, { id: string; name: string }[]>();
    for (const r of rows) {
      const list = consignByPlate.get(r.plate_id) ?? [];
      list.push({ id: r.owner_customer_id, name: r.name });
      consignByPlate.set(r.plate_id, list);
    }
    for (const plate of plates) {
      const consign = consignByPlate.get(plate.id) ?? [];
      const owners: string[] = [];
      if (Number(plate.quantityInStock) > 0) owners.push("İşletme");
      owners.push(...consign.map((c) => c.name));
      const decorated = plate as MaterialPlate & {
        owners?: string[];
        ownerCustomerIds?: string[];
        ownerCustomers?: { id: string; name: string }[];
      };
      decorated.owners = owners;
      decorated.ownerCustomerIds = consign.map((c) => c.id);
      // Kimlik + ad birlikte: düzenleme formu sahip adını müşteri listesi
      // çekmeden gösterebilsin.
      decorated.ownerCustomers = consign;
    }
  }

  /**
   * Dükkânda şu an stoğu (miktarı > 0) bulunan konsinye sahipleri — stok
   * listesindeki "sahip" süzgeci yalnız bunları önerir (tüm müşteri listesini
   * çekmek yerine).
   */
  async stockOwners(): Promise<{ id: string; name: string }[]> {
    const rows: { id: string; name: string }[] = await this.dataSource.query(
      `SELECT DISTINCT c.id, c.name
         FROM stock_levels sl
         JOIN customers c ON c.id = sl.owner_customer_id AND c.deleted_at IS NULL
         JOIN material_plates p ON p.id = sl.plate_id AND p.deleted_at IS NULL
        WHERE sl.shop_id = $1
          AND sl.owner_customer_id IS NOT NULL
          AND sl.quantity > 0
          AND sl.deleted_at IS NULL
        ORDER BY c.name`,
      [ShopContext.requireShopId()],
    );
    return rows.map((r) => ({ id: r.id, name: r.name }));
  }

  /**
   * Verilen kalemlerin GERÇEK konsinye sahiplerini (stok seviyelerinden) döner:
   * plateId → stoğu bulunan müşteri id'leri.
   *
   * Satışta kalemin kime ait olduğunu belirlemek için kullanılır: arayüz kalemi
   * "işletme stoğu" olarak işaretlemiş olsa bile, stok fiilen bir müşteriye
   * aitse o kalem konsinyedir ve sahibinin carisine yansımalıdır.
   */
  async consignmentOwners(
    plateIds: string[],
    manager?: EntityManager,
  ): Promise<Map<string, string[]>> {
    const byPlate = new Map<string, string[]>();
    if (!plateIds.length) return byPlate;
    const repo = manager
      ? manager.getRepository(StockLevel)
      : this.stockLevelsRepo;
    const rows = await repo
      .createQueryBuilder("sl")
      .select("sl.plate_id", "plateId")
      .addSelect("sl.owner_customer_id", "ownerCustomerId")
      .where("sl.plate_id IN (:...plateIds)", { plateIds })
      .andWhere("sl.owner_customer_id IS NOT NULL")
      .andWhere("sl.quantity > 0")
      .distinct(true)
      .getRawMany<{ plateId: string; ownerCustomerId: string }>();
    for (const row of rows) {
      const list = byPlate.get(row.plateId) ?? [];
      if (!list.includes(row.ownerCustomerId)) list.push(row.ownerCustomerId);
      byPlate.set(row.plateId, list);
    }
    return byPlate;
  }

  async findOne(id: string): Promise<MaterialPlate> {
    const plate = await this.platesRepo.findOne({
      where: { id },
      relations: { supplierPrices: true },
    });
    if (!plate) {
      throw new NotFoundException("Stok kalemi bulunamadı.");
    }
    return plate;
  }

  /**
   * Birden çok kalemi TEK sorguda yükler (satış/alış kalem döngülerinde kalem başına sorgu yerine).
   * `findOne`'dan farkı: piyasa fiyatları (`supplierPrices`) yüklenmez; yalnız kalem ve şablonu gerekir.
   * Bulunamayan kalem varsa `findOne` ile aynı hata.
   */
  async findMany(ids: string[], withDeleted = false): Promise<Map<string, MaterialPlate>> {
    const unique = [...new Set(ids)];
    if (!unique.length) return new Map();
    const rows = await this.platesRepo.find({ where: { id: In(unique) }, withDeleted });
    if (rows.length !== unique.length) {
      throw new NotFoundException("Stok kalemi bulunamadı.");
    }
    return new Map(rows.map((p) => [p.id, p]));
  }

  /** Bir kalemin depo/sahip bazlı stok seviyeleri (konsinye dahil). */
  listStockLevels(plateId: string): Promise<StockLevel[]> {
    return this.stockLevelsRepo.find({ where: { plateId } });
  }

  async update(id: string, dto: UpdatePlateDto): Promise<MaterialPlate> {
    const plate = await this.findOne(id);
    // Ad elle verilmez (kalemin alanlarından üretilir): eski istemcinin yolladığı `name` yok sayılır.
    // Depo yalnız oluştururken anlamlı (ilk stok); güncellemede varlığa yazılmaz (başka işletmenin kimliği bulaşmasın).
    // Stok kodu değişmez.
    const { attributes, name: _name, sku: _sku, warehouseId: _warehouseId, ...rest } = dto;
    if (rest.variant !== plate.variant) await this.assertCatalogVariant(plate.template?.categoryId, rest.variant);
    Object.assign(plate, rest);
    if (attributes) {
      plate.attributes = { ...plate.attributes, ...attributes };
    }
    // Güncellenen kalan ebat, türün standart tabaka ebadını aşamaz.
    const std = plate.template?.defaultSize;
    this.assertRemainingWithinSheet(
      plate.widthMm ?? null,
      plate.heightMm ?? null,
      std?.widthMm ?? null,
      std?.heightMm ?? null,
    );
    // Yalnız gelen alanlar yazılır: stok adedi bu arada değişmiş olabilir (bkz. definedFields).
    const patch = definedFields({ ...rest, ...(attributes && { attributes: plate.attributes }) });
    if (Object.keys(patch).length) await this.platesRepo.update(id, patch as Parameters<typeof this.platesRepo.update>[1]);
    if (patch.reorderLevel !== undefined) await spreadReorderLevel(this.platesRepo, id, patch.reorderLevel ?? null);
    const saved = await this.findOne(id);

    // Tabaka (AREA) malzemede kalan m² tükendiyse plakayı stoktan düş.
    if (
      saved.measurementType === MeasurementType.AREA &&
      (Number(saved.widthMm) <= 0 || Number(saved.heightMm) <= 0)
    ) {
      await this.deplete(saved.id);
      saved.isActive = false;
    }
    return saved;
  }

  /** Alt tür (Dökme, Çekme …) serbest yazılmaz: aynı malzeme türündeki ürün türlerinde tanımlı değerlerden seçilir. */
  async assertCatalogVariant(categoryId: string | null | undefined, variant: string | null | undefined): Promise<void> {
    const want = normalizeName(variant);
    if (!want) return;
    const rows = categoryId
      ? await this.platesRepo.manager.find(MaterialTemplate, { where: { categoryId }, select: { id: true, defaultVariant: true }, loadEagerRelations: false })
      : [];
    if (rows.some((t) => normalizeName(t.defaultVariant) === want)) return;
    throw new BadRequestException(`"${variant}" alt türü katalogda yok. Listeden seçin ya da önce bu alt türle bir ürün türü ekleyin.`);
  }

  async remove(id: string): Promise<void> {
    const plate = await this.findOne(id);
    await this.platesRepo.softRemove(plate);
  }

  /** Tek adetin alanı (m²) — yalnızca AREA tipinde anlamlıdır. */
  unitAreaM2(plate: MaterialPlate): number {
    if (plate.measurementType !== MeasurementType.AREA) {
      throw new BadRequestException(
        "Alan (m²) yalnızca tabaka (AREA) tipi malzemede hesaplanır.",
      );
    }
    return totalAreaM2(Number(plate.widthMm), Number(plate.heightMm), 1);
  }

  /**
   * Depo (ve opsiyonel konsinye sahibi) bazında stok miktarını delta kadar
   * değiştirir (alış → +, işleme/satış → −). ownerCustomerId null ise işletme
   * stoğudur ve plate.quantityInStock toplam cache'i de güncellenir.
   * Transaction ile atomik kalması için opsiyonel EntityManager alır.
   */
  async adjustStock(
    plateId: string,
    warehouseId: string,
    delta: number,
    ownerCustomerId: string | null = null,
    manager?: EntityManager,
    allowNegative = false,
    /** Hareket defterine yazılacak neden (verilmezse "düzeltme"). */
    meta?: MovementMeta,
  ): Promise<StockLevel> {
    // İşlem dışında çağrılırsa kendi işlemini açar: kilitsiz oku-değiştir-yaz, eşzamanlı iki düşüşte
    // biri diğerinin sonucunu ezerdi (kayıp güncelleme → fazla satış). Bugün tüm çağıranlar işlem içinde;
    // bu, yarın eklenecek bir çağıranın sessizce güvensiz olmasını engeller.
    if (!manager?.queryRunner?.isTransactionActive) {
      return this.dataSource.transaction((m) =>
        this.adjustStock(plateId, warehouseId, delta, ownerCustomerId, m, allowNegative, meta),
      );
    }
    const slRepo = manager.getRepository(StockLevel);
    const plateRepo = manager.getRepository(MaterialPlate);

    // Seviye satırı kilitlenir: aynı stoğa eşzamanlı iki düşüş birbirinin sonucunu görür.
    const findLevel = () =>
      slRepo.findOne({
        where: {
          plateId,
          warehouseId,
          ownerCustomerId: ownerCustomerId ?? IsNull(),
        },
        // FOR UPDATE, eager ilişkilerin dış birleşimine uygulanamaz.
        lock: { mode: "for_no_key_update" as const },
        loadEagerRelations: false,
      });
    let level = await findLevel();
    if (!level) {
      // Satır henüz yok: kilitlenecek bir şey de yok. Sahipsiz (işletme) stokta benzersiz kısıt NULL'u ayrı
      // sayar → iki eşzamanlı ilk giriş iki ayrı satır açıp stoğu ikiye bölebilirdi. Anahtar bazlı danışma
      // kilidiyle ilk oluşturma sıraya girer; kilidi alan, diğeri açtıysa onun satırını bulur.
      await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
        `stock_level:${plateId}:${warehouseId}:${ownerCustomerId ?? "-"}`,
      ]);
      level = await findLevel();
    }
    if (!level) {
      level = slRepo.create({
        plateId,
        warehouseId,
        ownerCustomerId: ownerCustomerId ?? null,
        quantity: 0,
      });
    }

    const next = Number(level.quantity) + delta;
    // Yalnız DÜŞÜŞ reddedilir: eksideki stoğa iade/giriş onu düzeltir, engellenmez.
    if (delta < 0 && next < 0 && !allowNegative) {
      throw new BadRequestException(
        `Yetersiz stok. Mevcut: ${level.quantity}, talep edilen düşüş: ${-delta}.`,
      );
    }
    // allowNegative: teklif→satış dönüşümü gibi taahhüt edilmiş satışlarda stok
    // negatife (backorder) düşebilir; böylece tek transaction'daki işleme
    // kalemleri de geri alınmaz, dönüşüm tamamlanır.
    level.quantity = next;
    const savedLevel = await slRepo.save(level);
    // Hareket defteri: seviye ile aynı transaction'da yazılır (bakiye = hareket toplamı).
    const unitRow = await plateRepo.findOne({
      where: { id: plateId },
      select: { id: true, unitOfMeasure: true },
      loadEagerRelations: false,
      withDeleted: true,
    });
    await recordMovement(manager, {
      plateId,
      warehouseId,
      ownerCustomerId,
      delta,
      balanceAfter: next,
      unit: unitRow?.unitOfMeasure ?? null,
      meta,
    });

    // İşletme stoğu (sahipsiz) ise toplam cache'i de güncelle.
    if (ownerCustomerId == null) {
      // Atomik artırım: farklı depolardaki eşzamanlı işlemler toplamı ezmez.
      await plateRepo.increment({ id: plateId }, "quantityInStock", delta);
      const plate = await plateRepo.findOne({ where: { id: plateId } });
      if (plate) {
        const newTotal = Number(plate.quantityInStock);
        const prevTotal = newTotal - delta;

        // Kritik stok eşiği aşağı geçildiyse uyarı olayı yay.
        if (
          delta < 0 &&
          plate.reorderLevel != null &&
          prevTotal > Number(plate.reorderLevel) &&
          newTotal <= Number(plate.reorderLevel)
        ) {
          this.eventEmitter.emit("stock.low", {
            plateId: plate.id,
            plateName: plate.name,
            warehouseId,
            quantity: newTotal,
            reorderLevel: Number(plate.reorderLevel),
            measurementType: plate.measurementType,
          });
        }
      }
    }
    return savedLevel;
  }

  /**
   * Satış/işleme tüketimi. TABAKA (AREA) malzemede stok adet değil EBAT olarak
   * düşülür: kesilen parçanın boyu (heightMm) kadar kalan BOY azalır, EN (tabaka
   * genişliği) sabit kalır — tam genişlikte şerit kesimi varsayımı. Böylece
   * 135×200 tabakadan 135×100 ya da 100×100 satıldığında kalan 135×100 olur.
   * Kalan boy ≤ 0 olursa tabaka stoktan çıkar. AREA dışı malzemede klasik adet
   * düşüşü uygulanır. Dönüş: AREA'da düşülen toplam boy (mm) — iptalde geri
   * eklemek için; adet düşüşünde 0.
   */
  async consume(opts: {
    plateId: string;
    warehouseId: string;
    quantity: number;
    /** Kesim ENİ (mm) — enlemesine (dikey şerit) kesim tespiti için. */
    consumedWidthMm?: number | null;
    consumedHeightMm?: number | null;
    /** Düşülecek m² (ebat verilmediyse: kesim boyu = m²×1e6 / kalan en). */
    areaM2?: number | null;
    /**
     * "Tabakanın tamamı kullanıldı": TABAKA (AREA) malzemede kesilen ebat yerine tabakanın
     * tamamı düşülür (kalan fire sayılır, stokta görünmez). Diğer malzemede etkisi yok.
     */
    whole?: boolean;
    ownerCustomerId?: string | null;
    manager: EntityManager;
    allowNegative?: boolean;
    /** Hareket defterine yazılacak neden (satış/iş kimliğiyle). */
    movement?: MovementMeta;
  }): Promise<{ widthReducedMm: number; heightReducedMm: number }> {
    const {
      plateId,
      warehouseId,
      quantity,
      ownerCustomerId = null,
      manager,
      allowNegative = false,
    } = opts;

    // Kayıt kilitlenir: aynı tabakayı aynı anda iki işlem (iki satış) düşemez;
    // ikincisi birincinin sonucunu (tükendi) görür. Kilit transaction sonuna kadar.
    const plate = await manager.findOne(MaterialPlate, {
      where: { id: plateId },
      lock: { mode: "for_no_key_update" },
      loadEagerRelations: false,
      // Tükenip soft-delete olmuş tabaka da AREA yolundan (ebat) düşülmeli;
      // aksi halde null gelip adet yoluna düşüyor ve "Yetersiz stok" hatası
      // veriyordu (örn. aynı plaka teklifte hem satılıp hem işlendiğinde).
      withDeleted: true,
    });

    // TABAKA (AREA): stok ebattan (giyotin kesim) düşülür — adet yoluna hiç
    // düşmez, böylece "Yetersiz stok (adet)" hatası AREA malzemede oluşamaz.
    if (plate && plate.measurementType === MeasurementType.AREA) {
      const qty = quantity || 1;
      const W = Number(plate.widthMm) || 0;
      const H = Number(plate.heightMm) || 0;
      // Tükenmiş tabakadan düşülemez (aynı anda iki satış, eski liste ...). Taahhüt
      // edilmiş işlemler (allowNegative: teklif dönüşümü, iş tamamlama) yine geçer.
      if (!allowNegative && (plate.deletedAt || W <= 0 || H <= 0)) {
        throw new BadRequestException(
          `${plate.name}: bu tabaka stokta kalmadı (başka bir işlemde tükendi). Listeyi yenileyin.`,
        );
      }
      if (opts.whole) {
        // Tamamı: tek tabaka, tam en × tam boy (iptalde düşülen eksen aynen iade edilir).
        return this.reduceSheet(plate, W, H, 1, manager, true, opts.movement);
      }
      let cutW =
        opts.consumedWidthMm != null && Number(opts.consumedWidthMm) > 0
          ? Number(opts.consumedWidthMm)
          : W; // en verilmediyse tam en (yatay şerit)
      let cutH = 0;
      if (opts.consumedHeightMm != null && Number(opts.consumedHeightMm) > 0) {
        cutH = Number(opts.consumedHeightMm);
      } else if (opts.areaM2 != null && Number(opts.areaM2) > 0 && cutW > 0) {
        // Boy verilmediyse m²'den kesim boyunu türet (kesim eni × boy = alan).
        cutH = (Number(opts.areaM2) * 1_000_000) / (cutW * qty);
      } else {
        cutH = H; // hiçbir bilgi yoksa tüm boyu tüket
      }
      cutW = Math.min(cutW, W || cutW);
      if (cutH <= 0 && cutW <= 0)
        return { widthReducedMm: 0, heightReducedMm: 0 };
      return this.reduceSheet(plate, cutW, cutH, qty, manager, allowNegative, opts.movement);
    }

    // AREA dışı: klasik adet düşüşü. Şerit/rulo (LENGTH) malzeme "sınırsız
    // uzunluk" gibi kullanılır: stok yetersiz olsa da düşüş engellenmez (miktar
    // negatife/backorder düşebilir, izlenmeye devam eder) → "Yetersiz stok" hatası
    // vermez. Diğer tiplerde çağıranın allowNegative tercihi geçerlidir.
    const unlimited =
      allowNegative || plate?.measurementType === MeasurementType.LENGTH;
    await this.adjustStock(
      plateId,
      warehouseId,
      -quantity,
      ownerCustomerId,
      manager,
      unlimited,
      opts.movement,
    );
    return { widthReducedMm: 0, heightReducedMm: 0 };
  }

  /**
   * Giyotin kesim modeli: W×H tabakadan cw×ch parça(lar) kesilince kalan yine
   * dikdörtgen kalacak şekilde TEK eksen düşürülür:
   *  - kesim tam-en (cw≈W)  → BOY düşer  (H −= ch×adet)  [yatay şerit]
   *  - kesim tam-boy (ch≈H)  → EN düşer   (W −= cw×adet)  [dikey şerit / enlemesine]
   *  - ikisinde de küçükse   → kalan alanı büyük bırakan eksene düşülür
   * Kalan ≤ 0 olursa tabaka tükenir (soft-remove). Dönüş: düşülen eksen miktarı.
   */
  private async reduceSheet(
    plate: MaterialPlate,
    cutW: number,
    cutH: number,
    qty: number,
    manager: EntityManager,
    allowNegative: boolean,
    movement?: MovementMeta,
  ): Promise<{ widthReducedMm: number; heightReducedMm: number }> {
    const W = Number(plate.widthMm) || 0;
    const H = Number(plate.heightMm) || 0;
    const tol = 1; // mm tolerans (yuvarlama)
    const fullWidth = cutW >= W - tol;
    const fullHeight = cutH >= H - tol;

    // Ekseni seç: tam-boy ise en düş; tam-en ise boy düş; ikisi de kısmiyse
    // kalan alanı daha büyük bırakan ekseni seç (asgari tüketim).
    let reduceWidth: boolean;
    if (fullHeight && !fullWidth) reduceWidth = true;
    else if (fullWidth && !fullHeight) reduceWidth = false;
    else if (fullWidth && fullHeight)
      reduceWidth = false; // tam tabaka → boydan tüket
    else {
      const remIfHeight = W * (H - cutH * qty);
      const remIfWidth = (W - cutW * qty) * H;
      reduceWidth = remIfWidth > remIfHeight;
    }

    const reduceBy = reduceWidth ? cutW * qty : cutH * qty;
    const current = reduceWidth ? W : H;
    const next = current - reduceBy;

    if (next <= 0) {
      if (next < -tol && !allowNegative) {
        throw new BadRequestException(
          `Yetersiz tabaka ${reduceWidth ? "eni" : "boyu"}. Kalan: ${current} mm, kesilen: ${reduceBy} mm.` +
            (qty > 1
              ? " Her stok kalemi tek bir tabakadır; birden çok tabaka için her tabakayı ayrı kalem olarak ekleyin."
              : ""),
        );
      }
      // Tabaka tümüyle tükendi: stok seviyelerini sıfırla + listeden kaldır.
      // Seviyeler SOFT-delete: iptalde tabaka aynı depo/sahiple geri gelebilsin.
      await this.clearLevels(manager, plate.id, movement ?? { type: "depletion" });
      plate.quantityInStock = 0;
      if (reduceWidth) plate.widthMm = 0;
      else plate.heightMm = 0;
      plate.isActive = false;
      await manager.save(MaterialPlate, plate);
      await manager.softRemove(MaterialPlate, plate);
      return reduceWidth
        ? { widthReducedMm: current, heightReducedMm: 0 }
        : { widthReducedMm: 0, heightReducedMm: current };
    }

    if (reduceWidth) plate.widthMm = next;
    else plate.heightMm = next;
    await manager.save(MaterialPlate, plate);
    // Kısmi kesim stok adedini değiştirmez; geçmişte görünsün diye 0 miktarlı bilgi satırı yazılır.
    // Sahipliği devredilmiş tabakada boşalmış seviye de durur: satır tabakanın üzerinde durduğu seviyeye yazılır.
    const lvl = await manager.getRepository(StockLevel).findOne({
      where: { plateId: plate.id },
      order: { quantity: "DESC" },
      loadEagerRelations: false,
    });
    if (lvl) {
      await recordMovement(manager, {
        plateId: plate.id,
        warehouseId: lvl.warehouseId,
        ownerCustomerId: lvl.ownerCustomerId,
        delta: 0,
        info: true,
        balanceAfter: Number(lvl.quantity),
        unit: plate.unitOfMeasure,
        meta: {
          ...(movement ?? { type: "processing" as const }),
          note: `Kesim: ${reduceWidth ? "en" : "boy"} ${reduceBy} mm düştü`,
        },
      });
    }
    return reduceWidth
      ? { widthReducedMm: reduceBy, heightReducedMm: 0 }
      : { widthReducedMm: 0, heightReducedMm: reduceBy };
  }

  /**
   * İş bitirilirken stoğa eklenen kalan parçayı geri alır: iş iptal edilince/silinince tabaka tam ebadıyla
   * döner, parça da kalırsa stok olduğundan fazla görünür. Parça bu arada kullanıldıysa (kesildi, satıldı,
   * taşındı) dokunulmaz.
   */
  async withdrawOffcuts(manager: EntityManager, jobId: string): Promise<void> {
    const rows: { plate_id: string }[] = await manager.query(
      `SELECT m.plate_id FROM stock_movements m
        WHERE m.shop_id = $1 AND m.ref_type = 'processing_job' AND m.ref_id = $2 AND m.type = 'initial'`,
      [ShopContext.requireShopId(), jobId],
    );
    for (const { plate_id: plateId } of rows) {
      const plate = await manager.findOne(MaterialPlate, {
        where: { id: plateId },
        lock: { mode: "for_no_key_update" },
        loadEagerRelations: false,
      });
      if (!plate) continue;
      const moves = await manager.count(StockMovement, { where: { plateId } });
      if (moves > 1) continue;
      await this.clearLevels(manager, plateId, {
        type: "return",
        refType: "processing_job",
        refId: jobId,
        note: "İş iptali: kalan parça geri alındı",
      });
      plate.quantityInStock = 0;
      plate.isActive = false;
      await manager.save(MaterialPlate, plate);
      await manager.softRemove(MaterialPlate, plate);
    }
  }

  /** Sayımda rafta bulunmayan tabaka stoktan kalkar: adedi 0 olup listede tam ebadıyla kalırsa yeniden satılabilirdi. */
  async removeMissingSheet(
    manager: EntityManager,
    plateId: string,
    movement: MovementMeta,
    /** Listeden elle silinmiş tabakanın stok seviyesi de kapansın (alımı geri alma). */
    withDeleted = false,
  ): Promise<void> {
    const plate = await manager.findOne(MaterialPlate, {
      where: { id: plateId },
      lock: { mode: "for_no_key_update" },
      loadEagerRelations: false,
      withDeleted,
    });
    if (!plate) return;
    await this.clearLevels(manager, plateId, movement);
    plate.quantityInStock = 0;
    plate.isActive = false;
    await manager.save(MaterialPlate, plate);
    await manager.softRemove(MaterialPlate, plate);
  }

  /**
   * İptal/iade: tabakaya düşülen ekseni (en veya boy) geri ekler (best-effort).
   * Tabaka silinmişse geri yükler. AREA dışı iadeler için adjustStock kullanılır.
   */
  async restoreSheet(
    plateId: string,
    widthMm: number,
    heightMm: number,
    manager: EntityManager,
    /** Tükenmiş tabakanın stok seviyesi kayıp/silinmişse açılacağı depo ve sahip. */
    fallback?: { warehouseId?: string | null; ownerCustomerId?: string | null },
    movement?: MovementMeta,
  ): Promise<void> {
    if (!widthMm && !heightMm) return;
    const plate = await manager.findOne(MaterialPlate, {
      where: { id: plateId },
      lock: { mode: "for_no_key_update" },
      loadEagerRelations: false,
      withDeleted: true,
    });
    if (!plate) return;
    if (widthMm) plate.widthMm = (Number(plate.widthMm) || 0) + widthMm;
    if (heightMm) plate.heightMm = (Number(plate.heightMm) || 0) + heightMm;
    // Tükenmiş tabakadan kesilen ikinci iş geri alınırken öteki eksen hâlâ 0'dır: tabaka ancak iki ölçüsü de varken döner
    // (yoksa stokta "2000×0" bir tabaka görünürdü).
    const gone = (v?: number | null) => v != null && Number(v) <= 0;
    const wasDepleted = !!plate.deletedAt && !gone(plate.widthMm) && !gone(plate.heightMm);
    if (wasDepleted) {
      plate.deletedAt = null;
      plate.isActive = true;
    }
    await manager.save(MaterialPlate, plate);
    if (wasDepleted) {
      // Tükenirken seviyeler soft-delete edildi: aynı depo/sahiple geri açılır
      // (tabaka = 1 adet). Eski sürümde fiziksel silinmişse yedek depo/sahip.
      const levels = manager.getRepository(StockLevel);
      await levels.restore({ plateId });
      const restored = await levels.find({ where: { plateId } });
      if (restored.length) {
        // Tabaka tektir: yalnız tükenirken üzerinde durduğu seviyeye döner. Sahipliği devredilmiş tabakada boşalmış
        // işletme seviyesi de duruyor; hepsine 1 yazılınca tabaka hem müşteride hem işletmede görünüyordu.
        let back = restored[0];
        if (restored.length > 1) {
          const last = await manager.findOne(StockMovement, {
            where: { plateId, quantity: LessThan(0) },
            order: { createdAt: "DESC" },
          });
          const owner = last ? last.ownerCustomerId : fallback?.ownerCustomerId;
          back =
            restored.find((l) => l.warehouseId === last?.warehouseId && (l.ownerCustomerId ?? null) === (owner ?? null)) ??
            restored.find((l) => (l.ownerCustomerId ?? null) === (owner ?? null)) ??
            back;
        }
        for (const l of [back]) {
          l.quantity = 1;
          await levels.save(l);
          await recordMovement(manager, {
            plateId,
            warehouseId: l.warehouseId,
            ownerCustomerId: l.ownerCustomerId,
            delta: 1,
            balanceAfter: 1,
            unit: plate.unitOfMeasure,
            meta: movement ?? { type: "return" },
          });
        }
      } else if (fallback?.warehouseId) {
        await levels.save(
          levels.create({
            plateId,
            warehouseId: fallback.warehouseId,
            ownerCustomerId: fallback.ownerCustomerId ?? null,
            quantity: 1,
          }),
        );
        await recordMovement(manager, {
          plateId,
          warehouseId: fallback.warehouseId,
          ownerCustomerId: fallback.ownerCustomerId ?? null,
          delta: 1,
          balanceAfter: 1,
          unit: plate.unitOfMeasure,
          meta: movement ?? { type: "return" },
        });
      }
      const business = await levels.find({
        where: { plateId, ownerCustomerId: IsNull() },
      });
      await manager.update(MaterialPlate, plateId, {
        quantityInStock: business.reduce((n, l) => n + Number(l.quantity), 0),
      });
    }
  }


  /**
   * Kalemin tüm stok seviyelerini (soft-delete ile) sıfırlar; her seviyenin kalan miktarı için
   * hareket defterine çıkış satırı yazar ki bakiye = hareket toplamı kalsın.
   */
  private async clearLevels(
    manager: EntityManager,
    plateId: string,
    meta: MovementMeta,
  ): Promise<void> {
    const repo = manager.getRepository(StockLevel);
    const levels = await repo.find({ where: { plateId }, loadEagerRelations: false });
    for (const l of levels) {
      const q = Number(l.quantity);
      if (!q) continue;
      await recordMovement(manager, {
        plateId,
        warehouseId: l.warehouseId,
        ownerCustomerId: l.ownerCustomerId,
        delta: -q,
        balanceAfter: 0,
        meta,
      });
    }
    await repo.update({ plateId }, { quantity: 0 });
    await repo.softDelete({ plateId });
  }

  /** Kalan (kesilmiş) ebat, standart tabaka ebadını aşarsa hata fırlatır. */
  private assertRemainingWithinSheet(
    widthMm: number | null,
    heightMm: number | null,
    sheetWidthMm: number | null,
    sheetHeightMm: number | null,
  ): void {
    if (
      (sheetWidthMm != null && widthMm != null && widthMm > sheetWidthMm) ||
      (sheetHeightMm != null && heightMm != null && heightMm > sheetHeightMm)
    ) {
      throw new BadRequestException(
        `Kalan ebat (${widthMm}x${heightMm}) tabaka ebadını (${sheetWidthMm}x${sheetHeightMm}) aşamaz.`,
      );
    }
  }


  /**
   * Stok sahipliğini taraflar arasında serbestçe aktarır (işletme↔müşteri ve
   * müşteri↔müşteri). Kaynak/hedef `null` ise o taraf işletmedir. Kaynaktaki
   * miktar düşülür, aynı miktar hedefe eklenir. Miktar verilmezse tümü aktarılır.
   */
  async transferOwnership(
    plateId: string,
    dto: TransferOwnershipDto,
  ): Promise<StockLevel> {
    const plate = await this.findOne(plateId);
    if (plate.measurementType === MeasurementType.AREA && dto.quantity != null && !Number.isInteger(dto.quantity)) {
      throw new BadRequestException("Tabakada devredilecek adet tam sayı olmalı.");
    }
    const fromOwner = dto.fromOwnerCustomerId ?? null;
    const toOwner = dto.toOwnerCustomerId ?? null;
    if (fromOwner === toOwner) {
      throw new BadRequestException("Kaynak ve hedef sahip aynı olamaz.");
    }
    if (fromOwner) await this.customersService.findOne(fromOwner);
    if (toOwner) await this.customersService.findOne(toOwner);

    return stockTransaction(this.dataSource, async (manager) => {
      const warehouse = dto.warehouseId
        ? await this.warehousesService.findOne(dto.warehouseId, manager)
        : await this.warehousesService.resolveDefault(
            this.defaultWarehouseCode,
            manager,
          );

      const source = await manager.getRepository(StockLevel).findOne({
        where: {
          plateId,
          warehouseId: warehouse.id,
          ownerCustomerId: fromOwner ?? IsNull(),
        },
      });
      const available = source ? Number(source.quantity) : 0;
      if (available <= 0) {
        throw new BadRequestException("Bu depoda aktarılacak stok bulunmuyor.");
      }
      const qty = dto.quantity ?? available;
      if (qty <= 0 || qty > available) {
        throw new BadRequestException(
          `Aktarılacak miktar 0 ile ${available} arasında olmalıdır.`,
        );
      }

      // Kaynaktan düş, hedefe ekle (adjustStock işletme tarafında cache'i günceller).
      const meta: MovementMeta = { type: "ownership", note: "Sahiplik devri" };
      await this.adjustStock(plateId, warehouse.id, -qty, fromOwner, manager, false, meta);
      return this.adjustStock(plateId, warehouse.id, qty, toOwner, manager, false, meta);
    });
  }

  /**
   * "Tamamını sat" / stoktan tamamen çıkar: tüm depo/sahip seviyelerini sıfırlar
   * ve plakayı (soft-delete) listeden kaldırır. Kalan m² tükendiğinde de çağrılır.
   */
  async deplete(plateId: string, seen: DepletePlateDto = {}): Promise<void> {
    await stockTransaction(this.dataSource, async (manager) => {
      const plate = await manager.findOne(MaterialPlate, {
        where: { id: plateId },
      });
      if (!plate) {
        throw new NotFoundException("Stok kalemi bulunamadı.");
      }
      // Eski ekran: görülenden az kaldıysa sonuç aynıdır; fazlası varsa kişinin bilmediği mal silinirdi.
      const more = seen?.expectedQuantity != null && Number(plate.quantityInStock) > seen.expectedQuantity;
      const owners = seen?.seenOwnerIds
        ? (await manager.find(StockLevel, { where: { plateId }, loadEagerRelations: false })).filter(
            (l) => l.ownerCustomerId && Number(l.quantity) > 0 && !seen.seenOwnerIds!.includes(l.ownerCustomerId),
          )
        : [];
      if (more || owners.length) {
        throw new ConflictException(
          `Bu malzemenin stoğu siz bakarken değişti (${owners.length ? "başka bir müşterinin malı eklenmiş" : `şimdi ${Number(plate.quantityInStock).toLocaleString("tr-TR")}`}). Stoktan çıkarılmadı; güncel hâline bakıp yeniden deneyin.`,
        );
      }
      // Tüm stok seviyelerini sıfırla (konsinye dahil) ve toplam cache'i temizle.
      await this.clearLevels(manager, plateId, { type: "depletion", note: "Tamamı stoktan çıkarıldı" });
      plate.quantityInStock = 0;
      plate.isActive = false;
      await manager.save(plate);
      await manager.softRemove(plate);
    });
  }

  /**
   * Verilen id'deki katalog kaydını çeker ve şablonun kategorisiyle eşleştiğini
   * doğrular. id `null` ise (ne dto'da ne şablonda tanımlı) `null` döner.
   */
  private async resolveCatalogRef<T extends { categoryId: string }>(
    service: { findOne(id: string): Promise<T> },
    id: string | null,
    templateCategoryId: string,
    label: string,
  ): Promise<T | null> {
    if (!id) return null;
    const record = await service.findOne(id);
    if (record.categoryId !== templateCategoryId) {
      throw new BadRequestException(
        `Seçilen ${label} bu şablonun kategorisine ait değil.`,
      );
    }
    return record;
  }
}

export { foldTr };

/**
 * Stok aramasının sözcükleri: "2,8" → "2.8", "1220x2440" → "1220", "2440";
 * "mm", "cm" gibi birimler atılır. LIKE joker karakterleri kaçırılır.
 */
export function searchTokens(search: string | undefined): string[] {
  if (!search?.trim()) return [];
  return search
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/(\d)\s*[xX×]\s*(\d)/g, "$1 $2")
    .replace(/(\d)(mm|cm)\b/gi, "$1")
    .split(/[\s[\]()/·,;|+]+/)
    .map((t) => t.trim().replace(/[%_\\]/g, (c) => `\\${c}`))
    .filter((t) => t && !/^(mm|cm|x)$/i.test(t))
    .slice(0, 8);
}
