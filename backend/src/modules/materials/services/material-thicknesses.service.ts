import { refreshTemplateNames } from '../template-names';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { normalizeNumber } from '../catalog-key.util';
import { MaterialThickness } from '../entities/material-thickness.entity';
import { MaterialTemplate } from '../entities/material-template.entity';
import { MaterialPlate } from '../entities/material-plate.entity';
import { CreateMaterialThicknessDto } from '../dto/create-material-thickness.dto';
import { UpdateMaterialThicknessDto } from '../dto/update-material-thickness.dto';
import { catalogInOrder } from '../catalog-order';
import { assertNotInPriceRule, refreshExclusions } from '../price-rule-links';
import { thicknessRef } from '../price-rule-match.util';

@Injectable()
export class MaterialThicknessesService {
  constructor(
    @InjectRepository(MaterialThickness)
    private readonly thicknessesRepo: Repository<MaterialThickness>,
    @InjectRepository(MaterialTemplate)
    private readonly templatesRepo: Repository<MaterialTemplate>,
    @InjectRepository(MaterialPlate)
    private readonly platesRepo: Repository<MaterialPlate>,
  ) {}

  /** Aynı kategoride aynı kalınlık varsa yenisi açılmaz, mevcut kayıt döner. */
  create(dto: CreateMaterialThicknessDto): Promise<MaterialThickness> {
    return catalogInOrder(() => this.findOrCreate(dto.categoryId, dto.valueMm));
  }

  /** Değere göre bulur, yoksa oluşturur (stok girişinde otomatik tanımlama). */
  async findOrCreate(
    categoryId: string,
    valueMm: number,
  ): Promise<MaterialThickness> {
    const existing = await this.findByValue(categoryId, valueMm);
    if (existing) return existing;
    return this.thicknessesRepo.save(
      this.thicknessesRepo.create({ categoryId, valueMm }),
    );
  }


  /** Değere göre bulur; yoksa null (hiçbir şey açmaz). */
  async findByValue(categoryId: string, valueMm: number): Promise<MaterialThickness | null> {
    const key = normalizeNumber(valueMm);
    return (await this.findAll(categoryId)).find((t) => normalizeNumber(t.valueMm) === key) ?? null;
  }

  findAll(categoryId?: string): Promise<MaterialThickness[]> {
    return this.thicknessesRepo.find({
      where: categoryId ? { categoryId } : {},
      order: { valueMm: 'ASC' },
    });
  }

  async findOne(id: string): Promise<MaterialThickness> {
    const thickness = await this.thicknessesRepo.findOne({ where: { id } });
    if (!thickness) {
      throw new NotFoundException('Kalınlık bulunamadı.');
    }
    return thickness;
  }

  async update(id: string, dto: UpdateMaterialThicknessDto): Promise<MaterialThickness> {
    const thickness = await this.findOne(id);
    Object.assign(thickness, dto);
    const saved = await this.thicknessesRepo.save(thickness);
    if (dto.valueMm !== undefined) {
      // Kalemlerdeki kopya da güncellensin (listede ve belgelerde eski kalınlık kalıyordu).
      await this.platesRepo.update({ thicknessId: id }, { thicknessMm: saved.valueMm });
      await refreshExclusions(this.thicknessesRepo.manager, 'thicknesses', thicknessRef(saved));
    }
    await refreshTemplateNames(this.thicknessesRepo.manager, { defaultThicknessId: id });
    return saved;
  }

  async remove(id: string): Promise<void> {
    const thickness = await this.findOne(id);
    const [templateUse, plateUse] = await Promise.all([
      this.templatesRepo.count({ where: { defaultThicknessId: id } }),
      this.platesRepo.count({ where: { thicknessId: id } }),
    ]);
    if (templateUse > 0 || plateUse > 0) {
      throw new ConflictException(
        'Bu kalınlığı kullanan şablon veya stok kalemi var; önce onları taşıyın veya silin.',
      );
    }
    await assertNotInPriceRule(this.thicknessesRepo.manager, 'thicknesses', id);
    await this.thicknessesRepo.softRemove(thickness);
  }
}
