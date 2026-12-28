import { refreshTemplateNames } from '../template-names';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { cleanName, normalizeName } from '../catalog-key.util';
import { MaterialBrand } from '../entities/material-brand.entity';
import { MaterialTemplate } from '../entities/material-template.entity';
import { MaterialPlate } from '../entities/material-plate.entity';
import { MaterialColor } from '../entities/material-color.entity';
import { CreateMaterialBrandDto } from '../dto/create-material-brand.dto';
import { UpdateMaterialBrandDto } from '../dto/update-material-brand.dto';
import { catalogInOrder } from '../catalog-order';
import { assertNotInPriceRule, refreshExclusions } from '../price-rule-links';
import { brandRef } from '../price-rule-match.util';

@Injectable()
export class MaterialBrandsService {
  constructor(
    @InjectRepository(MaterialBrand)
    private readonly brandsRepo: Repository<MaterialBrand>,
    @InjectRepository(MaterialTemplate)
    private readonly templatesRepo: Repository<MaterialTemplate>,
    @InjectRepository(MaterialPlate)
    private readonly platesRepo: Repository<MaterialPlate>,
    @InjectRepository(MaterialColor)
    private readonly colorsRepo: Repository<MaterialColor>,
  ) {}

  /**
   * Marka ekler. Aynı kategoride aynı ad (büyük/küçük harf ve fazladan boşluk
   * farkları yok sayılarak) zaten varsa YENİSİ AÇILMAZ, mevcut kayıt döner —
   * katalog kendiliğinden çoğalmaz.
   */
  create(dto: CreateMaterialBrandDto): Promise<MaterialBrand> {
    return catalogInOrder(() => this.findOrCreateByName(dto.categoryId, dto.name));
  }

  /** Ada göre bulur, yoksa oluşturur (stok girişinde otomatik tanımlama). */
  async findOrCreateByName(
    categoryId: string,
    name: string,
  ): Promise<MaterialBrand> {
    const key = normalizeName(name);
    if (!key) {
      throw new BadRequestException('Marka adı boş olamaz.');
    }
    const existing = await this.findByName(categoryId, name);
    if (existing) return existing;
    return this.brandsRepo.save(
      this.brandsRepo.create({ categoryId, name: cleanName(name) }),
    );
  }

  /** Ada göre bulur; yoksa null (hiçbir şey açmaz). */
  async findByName(categoryId: string, name: string): Promise<MaterialBrand | null> {
    const key = normalizeName(name);
    if (!key) return null;
    return (await this.findAll(categoryId)).find((b) => normalizeName(b.name) === key) ?? null;
  }

  findAll(categoryId?: string): Promise<MaterialBrand[]> {
    return this.brandsRepo.find({
      where: categoryId ? { categoryId } : {},
      order: { name: 'ASC' },
    });
  }

  async findOne(id: string): Promise<MaterialBrand> {
    const brand = await this.brandsRepo.findOne({ where: { id } });
    if (!brand) {
      throw new NotFoundException('Marka bulunamadı.');
    }
    return brand;
  }

  /** Başka bir markayla aynı ad verilebilir: kopyalar böyle eşitlenip Katalog sağlığı ile birleştirilir. */
  async update(id: string, dto: UpdateMaterialBrandDto): Promise<MaterialBrand> {
    const brand = await this.findOne(id);
    Object.assign(brand, dto);
    if (dto.name !== undefined) {
      brand.name = cleanName(dto.name);
      if (!brand.name) throw new BadRequestException('Marka adı boş olamaz.');
    }
    const saved = await this.brandsRepo.save(brand);
    if (dto.name !== undefined) {
      // Kalemlerdeki ad kopyası da güncellensin (listede ve belgelerde eski ad kalıyordu).
      await this.platesRepo.update({ brandId: id }, { brand: saved.name });
      await refreshExclusions(this.brandsRepo.manager, 'brands', brandRef(saved));
    }
    // Marka adı ürün türlerinin adına girer.
    await refreshTemplateNames(this.brandsRepo.manager, { defaultBrandId: id });
    return saved;
  }

  async remove(id: string): Promise<void> {
    const brand = await this.findOne(id);
    const [templateUse, plateUse] = await Promise.all([
      this.templatesRepo.count({ where: { defaultBrandId: id } }),
      this.platesRepo.count({ where: { brandId: id } }),
    ]);
    if (templateUse > 0 || plateUse > 0) {
      throw new ConflictException(
        'Bu markayı kullanan şablon veya stok kalemi var; önce onları taşıyın veya silin.',
      );
    }
    await assertNotInPriceRule(this.brandsRepo.manager, 'brands', id);
    // Bu markaya bağlı renkler genel renk olur (kodları korunur).
    await this.colorsRepo.update({ brandId: id }, { brandId: null });
    await this.brandsRepo.softRemove(brand);
  }
}
