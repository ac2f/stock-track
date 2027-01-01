import { stockTransaction } from '../../../common/shop/stock-transaction';
import { catalogInOrder } from '../catalog-order';
import { ShopContext } from '../../../common/shop/shop-context';
import { LimitsService } from '../../licensing/limits.service';
import { refreshTemplateNames } from '../template-names';
import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { MovementMeta } from '../../stock/stock-ledger';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';
import { assertSheetCount } from '../plate-sku.util';
import { normalizeName } from '../catalog-key.util';
import {
  BatchCreatePlatesDto,
  BatchCreateResult,
  BatchPlateItemDto,
} from '../dto/batch-create-plates.dto';
import { EnsureTemplateDto } from '../dto/ensure-template.dto';
import { MaterialTemplate } from '../entities/material-template.entity';
import { MaterialBrandsService } from './material-brands.service';
import { MaterialCategoriesService } from './material-categories.service';
import { MaterialColorsService } from './material-colors.service';
import { MaterialSizesService } from './material-sizes.service';
import { MaterialThicknessesService } from './material-thicknesses.service';
import { PlatesService } from './plates.service';
import { ChangeRequestView } from '../../change-requests/change-requests.service';
import {
  CatalogApprovalGate,
  CatalogApprovalNeeded,
  CategoryApprovalNeeded,
  namesKey,
  namesLabel,
  pendingResponse,
  PendingApprovalResponse,
  TemplateNames,
} from './catalog-approval.service';

/** İşlem boyunca kendiliğinden açılan katalog kayıtlarının kaydı. */
type AutoLog = BatchCreateResult['autoCreated'];

/**
 * Stok girişi (tekli ve toplu).
 *
 * İki işi vardır:
 *  1) Katalog kayıtlarını ADLA çözer — tür/marka/renk/ebat/kalınlık yoksa
 *     kendiliğinden açılır, gerekiyorsa şablon da. Böylece her malzeme, her
 *     marka, her renk için önceden tek tek tanım yapmak gerekmez.
 *  2) Tek istekte birden çok kalem kaydeder ve hangi katalog kayıtlarının
 *     yeni açıldığını raporlar (arayüz kullanıcıya bunu söyler).
 *
 * Var olan kayıt asla kopyalanmaz: eşleştirme normalize edilmiş ad üzerinden
 * yapılır ("Dekota" = "dekota" = " DEKOTA ").
 */
@Injectable()
export class PlateIntakeService {
  private readonly logger = new Logger(PlateIntakeService.name);

  constructor(
    @InjectRepository(MaterialTemplate)
    private readonly templatesRepo: Repository<MaterialTemplate>,
    private readonly categories: MaterialCategoriesService,
    private readonly brands: MaterialBrandsService,
    private readonly colors: MaterialColorsService,
    private readonly sizes: MaterialSizesService,
    private readonly thicknesses: MaterialThicknessesService,
    private readonly plates: PlatesService,
    private readonly approval: CatalogApprovalGate,
    private readonly limits: LimitsService,
  ) {}

  async createBatch(dto: BatchCreatePlatesDto, outer?: EntityManager, meta?: MovementMeta): Promise<BatchCreateResult> {
    const autoCreated: AutoLog = {
      categories: [],
      brands: [],
      colors: [],
      sizes: [],
      thicknesses: [],
      templates: [],
    };
    const plateIds: string[] = [];

    // Ayrıntılı katalogda (onay gerekiyorsa) önce bütün kalemlerin ürün türü aranır; açılması
    // gereken varsa HİÇBİR kalem yazılmaz (yarım giriş olmasın), türler onaya gönderilir.
    if (await this.approval.required()) {
      const missing = new Map<string, TemplateNames>();
      for (const item of dto.items) {
        if (item.templateId) continue;
        if (!(await this.resolveTemplate(item, autoCreated, false, true))) {
          const names = this.namesOf(item, false);
          missing.set(namesKey(names), names);
        }
      }
      if (missing.size) {
        const requests: ChangeRequestView[] = [];
        for (const names of missing.values()) requests.push(await this.approval.submitTemplateByNames(names));
        throw new ConflictException({
          code: 'CATALOG_APPROVAL_PENDING',
          message:
            `Kayıtlı olmayan ürün türleri sistem yöneticisinin onayına gönderildi: ${[...missing.values()].map(namesLabel).join('; ')}. ` +
            'Onaylanınca stok girişini tekrarlayın (hiçbir kalem kaydedilmedi).',
        });
      }
    } else {
      await this.assertCategories(dto.items);
    }

    const entries = dto.items.reduce((n, it) => n + Math.max(1, Math.floor(it.copies ?? 1)), 0);
    assertSheetCount(entries);

    // Stok limiti ÖN kontrolü (kilitsiz, alt sınır tahmini): kalemler tek tek ayrı işlemlerde yazıldığından limit
    // ortada dolarsa yarım giriş kalmasın diye aşırı toplu giriş hiçbir şey yazılmadan reddedilir. Kesin ve
    // eşzamanlılığa dayanıklı kontrol her kalem yazılırken PlatesService.createSheets içindedir.
    await this.limits.assertCanAdd(
      ShopContext.requireShopId(),
      'stock',
      entries,
    );

    const templateIds: string[] = [];
    for (const item of dto.items) templateIds.push((await this.resolveTemplate(item, autoCreated))!);

    // Kalemler ya hep birlikte yazılır ya hiç: ortadaki kalem hata verince öncekiler kalırsa, düzeltip yeniden
    // kaydeden kullanıcının stoğunda ikinci kez açılıyorlardı.
    const write = async (manager: EntityManager) => {
      for (const [n, item] of dto.items.entries()) {
        const copies = Math.max(1, Math.floor(item.copies ?? 1));
        for (let i = 0; i < copies; i++) {
          plateIds.push(
            ...(await this.plates.createSheets(
              { ...this.plateFields(item), templateId: templateIds[n] },
              manager,
              meta,
            )),
          );
          assertSheetCount(plateIds.length);
        }
      }
    };
    await (outer ? write(outer) : stockTransaction(this.templatesRepo.manager.connection, write));

    this.logger.log(
      `Toplu stok girişi: ${plateIds.length} kalem, ` +
        `${autoCreated.templates.length} yeni şablon.`,
    );
    return { created: plateIds.length, plateIds, autoCreated };
  }

  /**
   * Katalogda olmayan malzeme türünü yalnız sistem sahibi açar: başkası yazdıysa tür onaya gönderilir ve istek
   * hiçbir şey kaydetmeden reddedilir.
   */
  async assertCategories(items: Pick<BatchPlateItemDto, 'templateId' | 'categoryName' | 'measurementType'>[]): Promise<void> {
    const named = items.filter((i) => !i.templateId && i.categoryName?.trim());
    if (!named.length || !(await this.approval.categoryRequired())) return;
    const missing = new Map<string, (typeof named)[number]>();
    for (const i of named) if (!(await this.categories.findByName(i.categoryName!))) missing.set(normalizeName(i.categoryName), i);
    if (!missing.size) return;
    const names = [...missing.values()].map((i) => i.categoryName!.trim());
    for (const i of missing.values()) {
      await this.approval.submitCategoryCreate({ name: i.categoryName!, defaultMeasurementType: i.measurementType });
    }
    throw new ConflictException({
      code: 'CATALOG_APPROVAL_PENDING',
      message: `Katalogda olmayan malzeme türü sistem yöneticisinin onayına gönderildi: ${names.join(', ')}. Onaylanınca yeniden deneyin (hiçbir şey kaydedilmedi).`,
    });
  }

  /** Elle yazılmış alt tür (varyant) kabul edilmez; yalnız katalogdaki değerler. */
  async assertVariants(items: Pick<BatchPlateItemDto, 'templateId' | 'categoryName' | 'variant'>[]): Promise<void> {
    for (const i of items) {
      if (!i.variant?.trim()) continue;
      const categoryId = i.templateId
        ? (await this.templatesRepo.findOne({ where: { id: i.templateId }, select: { id: true, categoryId: true }, loadEagerRelations: false }))?.categoryId
        : (await this.categories.findByName(i.categoryName ?? ''))?.id;
      await this.plates.assertCatalogVariant(categoryId, i.variant);
    }
  }

  /**
   * Ürün türünü özelliklerinden bulur ya da açar ve ŞABLONU döner. Arama
   * sonucu boş çıkan ürün için "türü kaydet" ucu bunu kullanır: katalog
   * kayıtları (tür, marka, renk, kalınlık, ebat) yoksa açılır; aynı
   * özellikte bir tür varsa o döner. Alt tür, türde varsayılan olarak durur.
   */
  async ensureTemplate(
    dto: EnsureTemplateDto,
  ): Promise<
    | { template: MaterialTemplate; created: boolean; autoCreated: AutoLog }
    | (PendingApprovalResponse & { template: null; created: false })
  > {
    const autoCreated: AutoLog = {
      categories: [],
      brands: [],
      colors: [],
      sizes: [],
      thicknesses: [],
      templates: [],
    };
    const item = { ...dto } as unknown as BatchPlateItemDto;
    let id: string | null;
    try {
      id = await this.resolveTemplate(item, autoCreated, true);
    } catch (e) {
      // Ayrıntılı katalog: yeni ürün türü onaya gider. Teklif yazan kullanıcı kalemi stoksuz (adla)
      // sürdürebilir; stok girişi onaydan sonra yapılır.
      if (e instanceof CategoryApprovalNeeded) {
        const request = await this.approval.submitCategoryCreate({ name: e.categoryName, defaultMeasurementType: e.measurementType });
        return {
          ...pendingResponse(
            request,
            `"${e.categoryName}" malzeme türü katalogda yok; sistem yöneticisinin onayına gönderildi. Onaylanınca ürün türünü ekleyebilirsiniz.`,
          ),
          template: null,
          created: false,
        };
      }
      if (!(e instanceof CatalogApprovalNeeded)) throw e;
      const request = await this.approval.submitTemplateByNames(e.names);
      return {
        ...pendingResponse(
          request,
          `"${namesLabel(e.names)}" ürün türü sistem yöneticisinin onayına gönderildi. Onaylanınca katalogda görünür; ` +
            'bu arada teklif kalemini stoksuz (adla) yazabilirsiniz.',
        ),
        template: null,
        created: false,
      };
    }
    const template = await this.templatesRepo.findOneOrFail({ where: { id: id! } });
    return { template, created: autoCreated.templates.length > 0, autoCreated };
  }

  /**
   * Kalemin bu dükkândaki şablonunu ADLARDAN bulur ya da açar (tür, marka,
   * renk, kalınlık, ebat). Dükkânlar arası satışta karşı dükkânın kataloğunda
   * aynı malzemenin karşılığını bulmak için kullanılır.
   */
  async resolveTemplateByNames(
    item: BatchPlateItemDto,
    opts: { actorId?: string | null; context?: string } = {},
  ): Promise<string> {
    const log: AutoLog = { categories: [], brands: [], colors: [], sizes: [], thicknesses: [], templates: [] };
    // Ayrıntılı katalog: önce var olan aranır. Yoksa tür YİNE açılır (karşı taraf onaylamış bir alım
    // yarıda kalmasın, stok kaybolmasın) ve sistem sahibine sonradan inceleme talebi gider.
    // Basit katalogda bu yalnız malzeme türü de yoksa geçerlidir.
    const review =
      (await this.approval.required(opts.actorId)) ||
      (!item.templateId && (await this.approval.categoryRequired(opts.actorId)) && !(await this.categories.findByName(item.categoryName ?? '')));
    if (review) {
      const found = await this.resolveTemplate(item, log, false, true);
      if (found) return found;
      const id = (await CatalogApprovalGate.bypass(() => this.resolveTemplate(item, log)))!;
      const fresh = await this.templatesRepo.findOne({ where: { id } });
      await this.approval
        .submitTemplateReview(
          { id, name: fresh?.name ?? namesLabel(this.namesOf(item, false)) },
          this.namesOf(item, false),
          opts.actorId ?? null,
          opts.context ?? 'İşletmeler arası alım',
        )
        .catch((e) => this.logger.warn(`İnceleme talebi açılamadı: ${(e as Error).message}`));
      return id;
    }
    return (await this.resolveTemplate(item, log))!;
  }

  /** Kalemin ürün türünü tarif eden adlar (onay talebinde saklanır). */
  private namesOf(item: BatchPlateItemDto, variantOnTemplate: boolean): TemplateNames {
    return {
      categoryName: item.categoryName ?? '',
      measurementType: item.measurementType,
      brandName: item.brandName,
      colorName: item.colorName,
      colorCode: item.colorCode,
      thicknessMm: item.thicknessMm,
      sheetWidthMm: item.sheetWidthMm,
      sheetHeightMm: item.sheetHeightMm,
      variant: variantOnTemplate ? item.variant : undefined,
    };
  }

  /** BatchPlateItemDto'dan yalnızca plaka alanlarını ayıklar (ad alanları hariç). */
  private plateFields(item: BatchPlateItemDto) {
    const {
      categoryName: _c,
      templateName: _t,
      brandName: _b,
      colorName: _cn,
      colorCode: _cc,
      thicknessMm: _th,
      sheetWidthMm: _sw,
      sheetHeightMm: _sh,
      copies: _cp,
      sku: _sku,
      ...plate
    } = item;
    return plate;
  }

  /**
   * Kalemin şablonunu bulur ya da oluşturur. Şablon kimliği verilmişse
   * doğrudan kullanılır; verilmemişse tür + marka/renk/kalınlık/ebat
   * birleşiminden aranır, yoksa açılır.
   *
   * `dry`: hiçbir şey açmadan yalnız arar; bulunamazsa null döner. `dry` değilken ayrıntılı katalogda
   * (onay gerekiyorsa) açılması gereken tür için CatalogApprovalNeeded fırlatılır.
   */
  private async resolveTemplate(
    item: BatchPlateItemDto,
    log: AutoLog,
    variantOnTemplate = false,
    dry = false,
  ): Promise<string | null> {
    if (item.templateId) return item.templateId;

    const categoryName = item.categoryName?.trim();
    if (!categoryName) {
      throw new BadRequestException(
        'Stok kalemi için ya şablon (templateId) ya da ürün türü adı (categoryName) gerekir.',
      );
    }

    if (!dry && (await this.approval.required())) {
      const found = await this.resolveTemplate(item, log, variantOnTemplate, true);
      if (found) return found;
      throw new CatalogApprovalNeeded(this.namesOf(item, variantOnTemplate));
    }
    if (dry) return this.lookupTemplate(item, categoryName, variantOnTemplate);
    if ((await this.approval.categoryRequired()) && !(await this.categories.findByName(categoryName))) {
      throw new CategoryApprovalNeeded(categoryName, item.measurementType);
    }

    return catalogInOrder(() =>
      this.openTemplate(item, categoryName, log, variantOnTemplate),
    );
  }

  /** Türü ve özelliklerini adla bulur, olmayanı açar (aynı dükkânda sırayla yürür). */
  private async openTemplate(
    item: BatchPlateItemDto,
    categoryName: string,
    log: AutoLog,
    variantOnTemplate: boolean,
  ): Promise<string> {
    const beforeCategories = (await this.categories.findAll()).length;
    const category = await this.categories.findOrCreateByName(
      categoryName,
      item.measurementType,
    );
    if ((await this.categories.findAll()).length > beforeCategories) {
      log.categories.push(category.name);
    }

    const brand = item.brandName?.trim()
      ? await this.track(
          log.brands,
          () => this.brands.findAll(category.id),
          () => this.brands.findOrCreateByName(category.id, item.brandName!),
          (b) => b.name,
        )
      : null;

    const color = item.colorName?.trim()
      ? await this.track(
          log.colors,
          () => this.colors.findAll(category.id),
          () =>
            this.colors.findOrCreateByName(
              category.id,
              item.colorName!,
              item.colorCode,
              brand?.id ?? null,
            ),
          (c) => c.name,
        )
      : null;

    const thickness =
      item.thicknessMm != null
        ? await this.track(
            log.thicknesses,
            () => this.thicknesses.findAll(category.id),
            () => this.thicknesses.findOrCreate(category.id, item.thicknessMm!),
            (t) => `${Number(t.valueMm)}mm`,
          )
        : null;

    const size =
      item.sheetWidthMm != null && item.sheetHeightMm != null
        ? await this.track(
            log.sizes,
            () => this.sizes.findAll(category.id),
            () =>
              this.sizes.findOrCreate(
                category.id,
                item.sheetWidthMm!,
                item.sheetHeightMm!,
              ),
            (s) => `${Number(s.widthMm)}×${Number(s.heightMm)}`,
          )
        : null;

    // Aynı tür + aynı marka/renk/kalınlık/ebat → var olan şablon (kopya
    // açılmaz, ad farklı yazılmış olsa da). Birden çok aday varsa kalemin alt
    // türüyle aynı olan, yoksa alt türsüz olan, yoksa ilki seçilir; kalem kendi
    // alt türünü yine taşır. (Ad elle verilmez; `templateName` yok sayılır.)
    const existing = await this.pickExisting(category.id, brand, color, thickness, size, item, variantOnTemplate);
    if (existing) return existing.id;

    const created = await this.templatesRepo.save(
      this.templatesRepo.create({
        name: '',
        categoryId: category.id,
        measurementType:
          item.measurementType ??
          category.defaultMeasurementType ??
          MeasurementType.AREA,
        defaultBrandId: brand?.id ?? null,
        defaultColorId: color?.id ?? null,
        defaultThicknessId: thickness?.id ?? null,
        defaultSizeId: size?.id ?? null,
        // "Türü kaydet" yolunda alt tür türün kendi varsayılanıdır.
        ...(variantOnTemplate && item.variant?.trim()
          ? { defaultVariant: item.variant.trim() }
          : {}),
      }),
    );
    await refreshTemplateNames(this.templatesRepo.manager, { id: created.id });
    const fresh = await this.templatesRepo.findOne({ where: { id: created.id } });
    log.templates.push(fresh?.name ?? category.name);
    return created.id;
  }

  /** resolveTemplate'in eşleştirme kuralıyla, hiçbir şey açmadan arar. */
  private async lookupTemplate(
    item: BatchPlateItemDto,
    categoryName: string,
    variantOnTemplate: boolean,
  ): Promise<string | null> {
    const category = await this.categories.findByName(categoryName);
    if (!category) return null;
    let brand: { id: string } | null = null;
    if (item.brandName?.trim()) {
      brand = await this.brands.findByName(category.id, item.brandName);
      if (!brand) return null;
    }
    let color: { id: string } | null = null;
    if (item.colorName?.trim()) {
      color = await this.colors.findByName(category.id, item.colorName, item.colorCode, brand?.id ?? null);
      if (!color) return null;
    }
    let thickness: { id: string } | null = null;
    if (item.thicknessMm != null) {
      thickness = await this.thicknesses.findByValue(category.id, item.thicknessMm);
      if (!thickness) return null;
    }
    let size: { id: string } | null = null;
    if (item.sheetWidthMm != null && item.sheetHeightMm != null) {
      size = await this.sizes.findBySize(category.id, item.sheetWidthMm, item.sheetHeightMm);
      if (!size) return null;
    }
    const existing = await this.pickExisting(category.id, brand, color, thickness, size, item, variantOnTemplate);
    return existing?.id ?? null;
  }

  /** Aynı tür + özelliklerdeki var olan ürün türü (resolveTemplate ile aynı seçim kuralı). */
  private async pickExisting(
    categoryId: string,
    brand: { id: string } | null,
    color: { id: string } | null,
    thickness: { id: string } | null,
    size: { id: string } | null,
    item: BatchPlateItemDto,
    variantOnTemplate: boolean,
  ): Promise<MaterialTemplate | undefined> {
    const sameAttrs = (await this.templatesRepo.find({ where: { categoryId } })).filter(
      (t) =>
        (t.defaultBrandId ?? null) === (brand?.id ?? null) &&
        (t.defaultColorId ?? null) === (color?.id ?? null) &&
        (t.defaultThicknessId ?? null) === (thickness?.id ?? null) &&
        (t.defaultSizeId ?? null) === (size?.id ?? null),
    );
    const variant = normalizeName(item.variant);
    // "Türü kaydet" yolunda alt tür türün kendisidir: yalnız aynı alt türlü tür kullanılır.
    return variantOnTemplate
      ? sameAttrs.find((t) => normalizeName(t.defaultVariant) === variant)
      : (sameAttrs.find((t) => normalizeName(t.defaultVariant) === variant) ??
          sameAttrs.find((t) => !normalizeName(t.defaultVariant)) ??
          sameAttrs[0]);
  }

  /**
   * Bir katalog kaydını bulur/oluşturur ve YENİ açıldıysa günlüğe yazar
   * (kullanıcıya "şu kayıtlar kendiliğinden açıldı" diyebilmek için).
   */
  private async track<T extends { id: string }>(
    log: string[],
    listAll: () => Promise<T[]>,
    resolve: () => Promise<T>,
    labelOf: (row: T) => string,
  ): Promise<T> {
    const before = new Set((await listAll()).map((r) => r.id));
    const row = await resolve();
    if (!before.has(row.id)) log.push(labelOf(row));
    return row;
  }
}
