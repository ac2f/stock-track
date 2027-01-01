import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, Repository } from 'typeorm';
import { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import { MaterialTemplate } from '../entities/material-template.entity';
import { CreateMaterialTemplateDto } from '../dto/create-material-template.dto';
import { UpdateMaterialTemplateDto } from '../dto/update-material-template.dto';
import { MaterialCategoriesService } from './material-categories.service';
import { MaterialBrandsService } from './material-brands.service';
import { MaterialColorsService } from './material-colors.service';
import { MaterialSizesService } from './material-sizes.service';
import { MaterialThicknessesService } from './material-thicknesses.service';
import { CatalogDedupeService } from './catalog-dedupe.service';
import { templateKey, TemplateKeyFields } from '../catalog-key.util';
import { refreshTemplateNames } from '../template-names';
import { catalogInOrder } from '../catalog-order';

/** Ürün türünün düzenlenebilen alanları ve onay ekranındaki adları. */
export const TEMPLATE_FIELDS = {
  categoryId: 'Malzeme türü',
  measurementType: 'Ölçü birimi',
  defaultBrandId: 'Marka',
  defaultColorId: 'Renk',
  defaultThicknessId: 'Kalınlık',
  defaultSizeId: 'Ebat',
  defaultVariant: 'Alt tür',
  defaultAttributes: 'Özellikler',
  description: 'Açıklama',
  isActive: 'Durum',
} as const;
export type TemplateField = keyof typeof TEMPLATE_FIELDS;

const MEASUREMENT_NAMES: Record<string, string> = { area: 'Alan (m²)', length: 'Uzunluk (m)', piece: 'Adet' };

@Injectable()
export class MaterialTemplatesService {
  constructor(
    @InjectRepository(MaterialTemplate)
    private readonly templatesRepo: Repository<MaterialTemplate>,
    private readonly categoriesService: MaterialCategoriesService,
    private readonly brandsService: MaterialBrandsService,
    private readonly colorsService: MaterialColorsService,
    private readonly sizesService: MaterialSizesService,
    private readonly thicknessesService: MaterialThicknessesService,
    private readonly dedupe: CatalogDedupeService,
  ) {}

  /**
   * Aynı ürün türü ikinci kez açılmaz: aynı kategori + marka + renk + ebat +
   * kalınlık + alt tür (özelliksiz türde aynı ad) zaten varsa reddedilir.
   */
  private async assertUnique(fields: TemplateKeyFields, exceptId?: string): Promise<void> {
    const key = templateKey(fields);
    const rows = await this.templatesRepo.find({ where: { categoryId: fields.categoryId } });
    const dup = rows.find((t) => t.id !== exceptId && templateKey(t) === key);
    if (dup) {
      throw new ConflictException(
        `Bu özelliklerde bir ürün türü zaten var: "${dup.name}". Onu kullanın; ` +
          'farklı bir ürünse Tür/Varyant alanına ayırt edici bir bilgi yazın (ör. Dökme / Çekme).',
      );
    }
  }

  /**
   * Seçilen marka/renk/ebat/kalınlık kataloğu kayıtlarının `categoryId`'sinin
   * şablonun kategorisiyle eşleştiğini doğrular (örn. Pleksi şablonunda
   * Kompozit markası seçilemez).
   */
  private async validateCatalogRefs(
    categoryId: string,
    dto: Pick<
      CreateMaterialTemplateDto,
      'defaultBrandId' | 'defaultColorId' | 'defaultSizeId' | 'defaultThicknessId'
    >,
  ): Promise<void> {
    const checks: Array<[string | undefined, () => Promise<{ categoryId: string }>, string]> = [
      [dto.defaultBrandId, () => this.brandsService.findOne(dto.defaultBrandId as string), 'marka'],
      [dto.defaultColorId, () => this.colorsService.findOne(dto.defaultColorId as string), 'renk'],
      [dto.defaultSizeId, () => this.sizesService.findOne(dto.defaultSizeId as string), 'ebat'],
      [
        dto.defaultThicknessId,
        () => this.thicknessesService.findOne(dto.defaultThicknessId as string),
        'kalınlık',
      ],
    ];
    for (const [id, fetch, label] of checks) {
      if (!id) continue;
      const record = await fetch();
      if (record.categoryId !== categoryId) {
        throw new BadRequestException(
          `Seçilen ${label} bu şablonun kategorisine ait değil.`,
        );
      }
    }
  }

  /**
   * Markaya bağlı bir renk (kodu o markanın) başka markanın türünde
   * seçilemez; genel renkler (markasız) her markada seçilebilir.
   */
  private async validateColorBrand(
    colorId: string | null | undefined,
    brandId: string | null | undefined,
  ): Promise<void> {
    if (!colorId || !brandId) return;
    const color = await this.colorsService.findOne(colorId);
    if (color.brandId && color.brandId !== brandId) {
      const brand = await this.brandsService.findOne(color.brandId).catch(() => null);
      throw new BadRequestException(
        `Seçilen renk (${color.name}${color.code ? ` ${color.code}` : ''}) ${
          brand?.name ?? 'başka bir'
        } markasına ait; bu türün markasıyla aynı markanın rengini seçin.`,
      );
    }
  }

  /** Ekleme denetimleri (onaya göndermeden önce de çalışır: geçersiz talep açılmasın). */
  async validateCreate(dto: CreateMaterialTemplateDto): Promise<void> {
    await this.categoriesService.findOne(dto.categoryId);
    await this.validateCatalogRefs(dto.categoryId, dto);
    await this.validateColorBrand(dto.defaultColorId, dto.defaultBrandId);
    await this.assertUnique(dto);
  }

  /** Kimliklerle verilen özelliklerin okunur özeti (onay talebinin başlığı). */
  async describe(dto: CreateMaterialTemplateDto): Promise<string> {
    const category = await this.categoriesService.findOne(dto.categoryId);
    const brand = dto.defaultBrandId ? await this.brandsService.findOne(dto.defaultBrandId) : null;
    const color = dto.defaultColorId ? await this.colorsService.findOne(dto.defaultColorId) : null;
    const thickness = dto.defaultThicknessId ? await this.thicknessesService.findOne(dto.defaultThicknessId) : null;
    const size = dto.defaultSizeId ? await this.sizesService.findOne(dto.defaultSizeId) : null;
    return [
      category.name,
      brand?.name,
      color ? [color.name, color.code].filter(Boolean).join(' ') : null,
      thickness ? `${Number(thickness.valueMm)} mm` : null,
      size ? `${Number(size.widthMm)}×${Number(size.heightMm)}` : null,
      dto.defaultVariant?.trim(),
    ]
      .filter(Boolean)
      .join(' · ');
  }

  /** Alan değerlerinin okunur karşılığı (onay ekranındaki eski/yeni farkı). */
  async readable(fields: Partial<Record<TemplateField, unknown>>): Promise<Record<string, unknown>> {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      const id = v as string;
      if (v === null || v === undefined || v === '') out[k] = null;
      else if (k === 'categoryId') out[k] = (await this.categoriesService.findOne(id)).name;
      else if (k === 'defaultBrandId') out[k] = (await this.brandsService.findOne(id)).name;
      else if (k === 'defaultColorId') {
        const c = await this.colorsService.findOne(id);
        out[k] = [c.name, c.code].filter(Boolean).join(' ');
      } else if (k === 'defaultThicknessId') out[k] = `${Number((await this.thicknessesService.findOne(id)).valueMm)} mm`;
      else if (k === 'defaultSizeId') {
        const s = await this.sizesService.findOne(id);
        out[k] = `${Number(s.widthMm)}×${Number(s.heightMm)}`;
      } else if (k === 'measurementType') out[k] = MEASUREMENT_NAMES[id] ?? id;
      else if (k === 'isActive') out[k] = v ? 'Aktif' : 'Pasif';
      else if (typeof v === 'object') out[k] = Object.entries(v).map(([a, b]) => `${a}: ${String(b)}`).join(', ') || null;
      else out[k] = v;
    }
    return out;
  }

  create(dto: CreateMaterialTemplateDto): Promise<MaterialTemplate> {
    return catalogInOrder(() => this.createUnique(dto));
  }

  private async createUnique(dto: CreateMaterialTemplateDto): Promise<MaterialTemplate> {
    await this.validateCreate(dto);
    // Ad elle verilmez: kaydedildikten sonra özelliklerden üretilir (eager ilişkiler yüklü hâlde).
    const { name: _name, ...fields } = dto;
    const saved = await this.templatesRepo.save(
      this.templatesRepo.create({
        ...fields,
        name: '',
        defaultAttributes: dto.defaultAttributes ?? {},
      }),
    );
    await refreshTemplateNames(this.templatesRepo.manager, { id: saved.id });
    return this.findOne(saved.id);
  }

  findAll(filters: {
    categoryId?: string;
    search?: string;
  }): Promise<MaterialTemplate[]> {
    const where: FindOptionsWhere<MaterialTemplate> = {};
    if (filters.categoryId) {
      where.categoryId = filters.categoryId;
    }
    if (filters.search) {
      where.name = ILike(`%${filters.search}%`);
    }
    return this.templatesRepo.find({ where, order: { name: 'ASC' } });
  }

  async findOne(id: string): Promise<MaterialTemplate> {
    const template = await this.templatesRepo.findOne({ where: { id } });
    if (!template) {
      throw new NotFoundException('Malzeme şablonu bulunamadı.');
    }
    return template;
  }

  /** Düzenleme denetimleri (onaya göndermeden önce ve onay anında da çalışır). Yazılacak alanlar `fields`tadır. */
  async prepareUpdate(
    id: string,
    input: UpdateMaterialTemplateDto,
  ): Promise<{ template: MaterialTemplate; fields: Omit<UpdateMaterialTemplateDto, 'name'> }> {
    const template = await this.findOne(id);
    // Marka, renk, ebat ve kalınlık malzeme türünün kataloğundandır: tür değişince yenisi verilmeyen silinir,
    // yoksa Dekota'ya çevrilen kayıtta Pleksi'nin markası kalırdı.
    const moved = !!input.categoryId && input.categoryId !== template.categoryId;
    const dto = (
      moved
        ? {
            ...input,
            defaultBrandId: input.defaultBrandId ?? null,
            defaultColorId: input.defaultColorId ?? null,
            defaultSizeId: input.defaultSizeId ?? null,
            defaultThicknessId: input.defaultThicknessId ?? null,
          }
        : input
    ) as UpdateMaterialTemplateDto;
    const categoryId = dto.categoryId ?? template.categoryId;
    if (dto.categoryId) {
      await this.categoriesService.findOne(dto.categoryId);
    }
    await this.validateCatalogRefs(categoryId, dto);
    await this.validateColorBrand(
      dto.defaultColorId !== undefined ? dto.defaultColorId : template.defaultColorId,
      dto.defaultBrandId !== undefined ? dto.defaultBrandId : template.defaultBrandId,
    );
    await this.assertUnique(
      {
        categoryId,
        defaultBrandId: dto.defaultBrandId !== undefined ? dto.defaultBrandId : template.defaultBrandId,
        defaultColorId: dto.defaultColorId !== undefined ? dto.defaultColorId : template.defaultColorId,
        defaultSizeId: dto.defaultSizeId !== undefined ? dto.defaultSizeId : template.defaultSizeId,
        defaultThicknessId:
          dto.defaultThicknessId !== undefined ? dto.defaultThicknessId : template.defaultThicknessId,
        defaultVariant: dto.defaultVariant !== undefined ? dto.defaultVariant : template.defaultVariant,
      },
      id,
    );
    // Ad elle verilmez (eski istemcinin yolladığı yok sayılır); özellikler değişince yeniden üretilir.
    const { name: _name, ...fields } = dto;
    return { template, fields };
  }

  /** Verilen alanlar ve türdeki şimdiki değerleri (aynı olanları talep servisi eler). */
  async updateDiff(id: string, input: UpdateMaterialTemplateDto) {
    const { template, fields } = await this.prepareUpdate(id, input);
    const values: Record<string, unknown> = {};
    const before: Record<string, unknown> = {};
    for (const k of Object.keys(TEMPLATE_FIELDS) as TemplateField[]) {
      if (fields[k] === undefined) continue;
      values[k] = fields[k];
      before[k] = template[k] ?? null;
    }
    return { template, values, before };
  }

  async update(id: string, input: UpdateMaterialTemplateDto): Promise<MaterialTemplate> {
    const { fields } = await this.prepareUpdate(id, input);
    // Object.assign + save, eager yüklü ilişki nesneleri (defaultSize vb.) FK
    // kolonundaki değişikliği eziyordu (TypeORM ilişki nesnesini önceler) →
    // kolonları doğrudan güncelle, sonra taze halini dön.
    if (Object.keys(fields).length > 0) {
      await this.templatesRepo.update(
        id,
        // JSON kolonu (defaultAttributes) TypeORM update tipiyle uyumsuz görünür
        // (bilinen tip kısıtı) — çalışma zamanında sorunsuz.
        { ...fields } as QueryDeepPartialEntity<MaterialTemplate>,
      );
    }
    await refreshTemplateNames(this.templatesRepo.manager, { id });
    return this.findOne(id);
  }

  /**
   * Kopya ürün türlerini bu türe birleştirir: stok kalemleri bu türe taşınır,
   * kopyalar silinir. Hepsi aynı kategoride olmalı.
   */
  async merge(id: string, sourceIds: string[]): Promise<{ merged: number; template: MaterialTemplate }> {
    const { sources } = await this.mergeParts(id, sourceIds);
    const merged = await this.dedupe.mergeTemplates(
      id,
      sources.map((s) => s.id),
    );
    return { merged, template: await this.findOne(id) };
  }

  /** Birleştirmenin hedefi ve kopyaları (doğrulanmış: hepsi var, aynı malzeme türünde). */
  async mergeParts(id: string, sourceIds: string[]): Promise<{ target: MaterialTemplate; sources: MaterialTemplate[] }> {
    const target = await this.findOne(id);
    const sources: MaterialTemplate[] = [];
    for (const sid of new Set(sourceIds)) {
      if (sid === id) continue;
      const src = await this.findOne(sid);
      if (src.categoryId !== target.categoryId) {
        throw new BadRequestException('Yalnız aynı malzeme türündeki ürün türleri birleştirilebilir.');
      }
      sources.push(src);
    }
    return { target, sources };
  }

  /** Ürün türüne bağlı (silinmemiş) stok kalemi sayısı — silme talebinin anlık görüntüsü için. */
  plateCount(id: string): Promise<number> {
    return this.templatesRepo.manager
      .query(`SELECT count(*)::int AS n FROM material_plates WHERE template_id = $1 AND deleted_at IS NULL`, [id])
      .then((r: { n: number }[]) => Number(r[0]?.n ?? 0));
  }

  /**
   * Silinebilir mi? Türü silinen stok kalemi her yerde adsız ("—") kalırdı; açık teklifte stoğa eklenmeyi bekleyen
   * malzeme de kabulde "şablon bulunamadı" ile takılırdı. Onaya göndermeden önce de denetlenir.
   */
  async assertRemovable(id: string): Promise<MaterialTemplate> {
    const template = await this.findOne(id);
    const plates = await this.plateCount(id);
    if (plates > 0) {
      throw new ConflictException(
        `Bu ürün türüne bağlı ${plates} stok kalemi var; silinemez. Kullanmayacaksanız türü düzenleyip pasif yapın ya da başka bir türle birleştirin.`,
      );
    }
    const [{ n }]: { n: number }[] = await this.templatesRepo.manager.query(
      `SELECT count(DISTINCT qi.quote_id)::int AS n FROM quote_items qi JOIN quotes q ON q.id = qi.quote_id
        WHERE qi.new_material->>'templateId' = $1 AND qi.plate_id IS NULL AND qi.deleted_at IS NULL
          AND q.deleted_at IS NULL AND q.status IN ('draft', 'sent')`,
      [id],
    );
    if (n > 0) {
      throw new ConflictException(
        `Bu ürün türü ${n} açık teklifte stoğa eklenecek malzeme olarak duruyor; önce teklifi sonuçlandırın ya da kalemi değiştirin.`,
      );
    }
    return template;
  }

  async remove(id: string): Promise<void> {
    const template = await this.assertRemovable(id);
    await this.templatesRepo.softRemove(template);
  }
}
