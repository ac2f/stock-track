import { BadRequestException, Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ShopContext } from '../../../common/shop/shop-context';
import { ChangeRequestAppliers } from '../../change-requests/change-request-appliers';
import type { ChangeRequest } from '../../change-requests/change-request.entity';
import { sameValue, type ChangeRow } from '../../change-requests/change-request.types';
import { CreateMaterialCategoryDto } from '../dto/create-material-category.dto';
import { CreateMaterialTemplateDto } from '../dto/create-material-template.dto';
import { UpdateMaterialTemplateDto } from '../dto/update-material-template.dto';
import { EnsureTemplateDto } from '../dto/ensure-template.dto';
import { MaterialCategoryEntity } from '../entities/material-category.entity';
import { MaterialTemplate } from '../entities/material-template.entity';
import { CatalogApprovalGate, namesLabel, TemplateNames } from './catalog-approval.service';
import { CatalogDedupeService } from './catalog-dedupe.service';
import { MaterialCategoriesService } from './material-categories.service';
import { MaterialTemplatesService, TEMPLATE_FIELDS, type TemplateField } from './material-templates.service';
import { PlateIntakeService } from './plate-intake.service';

/** Talebin işletmesinde, onay denetimi olmadan çalıştırır. */
const inShop = <T>(cr: ChangeRequest, fn: () => Promise<T>): Promise<T> =>
  ShopContext.forShop(cr.shopId, () => CatalogApprovalGate.bypass(fn));

const NAME_LABELS: Record<string, string> = {
  categoryName: 'Malzeme türü',
  brandName: 'Marka',
  colorName: 'Renk',
  colorCode: 'Renk kodu',
  thicknessMm: 'Kalınlık (mm)',
  sheetWidthMm: 'En (mm)',
  sheetHeightMm: 'Boy (mm)',
  variant: 'Alt tür',
  measurementType: 'Ölçü birimi',
};

/**
 * Katalog taleplerinin onayda uygulanması. Her uygulama talebin işletmesinin bağlamında ve
 * onay denetimi atlanarak (CatalogApprovalGate.bypass) yapılır; böylece aynı kurallar (aynı ad/özellik
 * varsa yenisi açılmaz, kullanılan tür silinmez) onay anında yeniden denetlenir.
 */
@Injectable()
export class CatalogApprovalAppliers implements OnModuleInit {
  constructor(
    private readonly appliers: ChangeRequestAppliers,
    private readonly categories: MaterialCategoriesService,
    private readonly templates: MaterialTemplatesService,
    private readonly intake: PlateIntakeService,
    private readonly dedupe: CatalogDedupeService,
    @InjectRepository(MaterialCategoryEntity) private readonly categoriesRepo: Repository<MaterialCategoryEntity>,
    @InjectRepository(MaterialTemplate) private readonly templatesRepo: Repository<MaterialTemplate>,
  ) {}

  onModuleInit(): void {
    this.appliers.register('catalog_category_create', {
      conflicts: (cr) =>
        inShop(cr, async () => {
          const existing = await this.categories.findByName(String(cr.proposed.name ?? ''));
          return existing ? [`"${existing.name}" adında tür artık var (onayda yenisi açılmaz, o kullanılır)`] : [];
        }),
      apply: (cr) =>
        inShop(cr, async () => {
          const c = await this.categories.create({
            name: String(cr.proposed.name),
            defaultMeasurementType: (cr.proposed.defaultMeasurementType ?? undefined) as CreateMaterialCategoryDto['defaultMeasurementType'],
          });
          return { categoryId: c.id, name: c.name };
        }),
      rows: (cr) => [{ key: 'name', label: 'Malzeme türü', before: null, after: cr.proposed.name }],
    });

    this.appliers.register('catalog_category_rename', {
      conflicts: (cr) =>
        inShop(cr, async () => {
          const c = await this.categoriesRepo.findOne({ where: { id: String(cr.proposed.categoryId) } });
          if (!c) return ['Tür artık yok (silinmiş)'];
          return c.name !== cr.snapshot.name ? [`Tür adı değişmiş: "${String(cr.snapshot.name)}" → "${c.name}"`] : [];
        }),
      apply: (cr) =>
        inShop(cr, async () => {
          const c = await this.categories.update(String(cr.proposed.categoryId), { name: String(cr.proposed.name) });
          return { categoryId: c.id, name: c.name };
        }),
      rows: (cr) => [{ key: 'name', label: 'Malzeme türü adı', before: cr.snapshot.name, after: cr.proposed.name }],
    });

    this.appliers.register('catalog_category_delete', {
      conflicts: (cr) =>
        inShop(cr, async () => {
          const c = await this.categoriesRepo.findOne({ where: { id: String(cr.proposed.categoryId) } });
          if (!c) return ['Tür artık yok (silinmiş)'];
          const out: string[] = [];
          if (c.name !== cr.snapshot.name) out.push(`Tür adı değişmiş: "${String(cr.snapshot.name)}" → "${c.name}"`);
          return out;
        }),
      apply: (cr) =>
        inShop(cr, async () => {
          const id = String(cr.proposed.categoryId);
          const c = await this.categoriesRepo.findOne({ where: { id } });
          // Talep açıldıktan sonra başka yoldan silinmişse yapılacak bir şey yok.
          if (!c) return { alreadyRemoved: true };
          await this.categories.remove(id);
          return { removed: id };
        }),
      rows: (cr) => [{ key: 'name', label: 'Silinecek tür', before: cr.snapshot.name ?? cr.proposed.name, after: null }],
    });

    this.appliers.register('catalog_template_create', {
      conflicts: (cr) =>
        inShop(cr, async () => {
          if (cr.proposed.mode !== 'ids') return [];
          // Kimliklerle verilen talepte marka/renk … kayıtları sonradan silinmiş olabilir.
          try {
            await this.templates.validateCreate(cr.proposed.template as CreateMaterialTemplateDto);
            return [];
          } catch (e) {
            return [(e as Error).message];
          }
        }),
      apply: (cr) =>
        inShop(cr, async () => {
          if (cr.proposed.mode === 'ids') {
            const t = await this.templates.create(cr.proposed.template as CreateMaterialTemplateDto);
            return { templateId: t.id, name: t.name };
          }
          const names = cr.proposed.names as TemplateNames | undefined;
          if (!names?.categoryName) throw new BadRequestException('Talepte ürün türü bilgisi eksik.');
          const res = await this.intake.ensureTemplate(names as EnsureTemplateDto);
          if (!res.template) throw new BadRequestException('Ürün türü açılamadı.');
          return { templateId: res.template.id, name: res.template.name, created: res.created };
        }),
      rows: (cr) => {
        if (cr.proposed.mode === 'names') return nameRows(cr.proposed.names as TemplateNames);
        return [{ key: 'label', label: 'Ürün türü', before: null, after: cr.proposed.label }];
      },
    });

    this.appliers.register('catalog_template_update', {
      conflicts: (cr) =>
        inShop(cr, async () => {
          const was = (cr.snapshot.values ?? {}) as Record<string, unknown>;
          try {
            const { before } = await this.templates.updateDiff(cr.subjectKey, templateValues(cr));
            const moved = Object.keys(before).filter((k) => !sameValue(before[k], was[k]));
            if (!moved.length) return [];
            const now = await this.templates.readable(before);
            const text = (cr.snapshot.text ?? {}) as Record<string, unknown>;
            return moved.map((k) => `${TEMPLATE_FIELDS[k as TemplateField]} bu arada değişmiş: ${String(text[k] ?? '—')} → ${String(now[k] ?? '—')}`);
          } catch (e) {
            return [(e as Error).message];
          }
        }),
      apply: (cr) =>
        inShop(cr, async () => {
          const t = await this.templates.update(cr.subjectKey, templateValues(cr));
          return { templateId: t.id, name: t.name };
        }),
      rows: (cr) => {
        const before = (cr.snapshot.text ?? {}) as Record<string, unknown>;
        const after = (cr.proposed.text ?? {}) as Record<string, unknown>;
        return (Object.keys(TEMPLATE_FIELDS) as TemplateField[])
          .filter((k) => k in templateValues(cr))
          .map((k) => ({ key: k, label: TEMPLATE_FIELDS[k], before: before[k] ?? null, after: after[k] ?? null }));
      },
    });

    this.appliers.register('catalog_template_delete', {
      conflicts: (cr) =>
        inShop(cr, async () => {
          const t = await this.templatesRepo.findOne({ where: { id: String(cr.proposed.templateId) } });
          if (!t) return ['Ürün türü artık yok (silinmiş)'];
          const out: string[] = [];
          const plates = await this.templates.plateCount(t.id);
          if (plates !== Number(cr.snapshot.plateCount ?? 0)) {
            out.push(`Bağlı stok kalemi sayısı değişmiş: ${Number(cr.snapshot.plateCount ?? 0)} → ${plates}`);
          }
          return out;
        }),
      apply: (cr) =>
        inShop(cr, async () => {
          const id = String(cr.proposed.templateId);
          const t = await this.templatesRepo.findOne({ where: { id } });
          if (!t) return { alreadyRemoved: true };
          await this.templates.remove(id);
          return { removed: id };
        }),
      rows: (cr) => [
        { key: 'name', label: 'Silinecek ürün türü', before: cr.snapshot.name ?? cr.proposed.name, after: null },
        { key: 'plateCount', label: 'Bağlı stok kalemi', before: cr.snapshot.plateCount ?? 0, after: cr.snapshot.plateCount ?? 0 },
      ],
    });

    this.appliers.register('catalog_template_merge', {
      conflicts: (cr) =>
        inShop(cr, async () => {
          try {
            await this.templates.mergeParts(String(cr.proposed.targetId), (cr.proposed.sourceIds as string[]) ?? []);
            return [];
          } catch (e) {
            return [(e as Error).message];
          }
        }),
      apply: (cr) =>
        inShop(cr, async () => {
          const res = await this.templates.merge(String(cr.proposed.targetId), (cr.proposed.sourceIds as string[]) ?? []);
          return { merged: res.merged, templateId: res.template.id };
        }),
      rows: (cr) => {
        const snap = cr.snapshot as { target?: { name: string }; sources?: { name: string }[] };
        return [
          ...(snap.sources ?? []).map((s, i) => ({ key: `source${i}`, label: 'Birleşip silinecek', before: s.name, after: null })),
          { key: 'target', label: 'Korunacak ürün türü', before: snap.target?.name ?? null, after: snap.target?.name ?? null },
        ];
      },
    });

    this.appliers.register('catalog_dedupe', {
      // Küme listesi talep anındadır; onayda katalog yeniden taranır (güncel kopyalar birleşir).
      apply: (cr) =>
        inShop(cr, async () => {
          const rep = await CatalogApprovalGate.bypass(() => this.dedupe.applyUntilStable());
          return { merged: rep.merged };
        }),
      rows: (cr) => {
        const p = cr.proposed as { categories?: { label: string; mergeCount: number }[]; templates?: { label: string; mergeCount: number }[] };
        return [
          ...(p.categories ?? []).map((g, i) => ({ key: `c${i}`, label: 'Malzeme türü kopyası', before: `${g.label} (+${g.mergeCount} kopya)`, after: g.label })),
          ...(p.templates ?? []).map((g, i) => ({ key: `t${i}`, label: 'Ürün türü kopyası', before: `${g.label} (+${g.mergeCount} kopya)`, after: g.label })),
        ];
      },
    });

    this.appliers.register('catalog_template_review', {
      // Tür zaten açılmıştır: onay yalnız kalıcı kılar.
      apply: async () => ({ kept: true }),
      // Ret: tür pasife alınır (yeni seçimlerde çıkmaz); bağlı stok kalemleri olduğu gibi durur.
      onReject: (cr) =>
        inShop(cr, async () => {
          await this.templatesRepo.update({ id: String(cr.proposed.templateId) }, { isActive: false });
        }),
      rows: (cr) => [
        { key: 'label', label: 'Açılan ürün türü', before: null, after: cr.proposed.label },
        { key: 'context', label: 'Nereden', before: null, after: cr.proposed.context ?? null },
        ...nameRows((cr.proposed.names ?? {}) as TemplateNames),
      ],
    });
  }
}

const templateValues = (cr: ChangeRequest): UpdateMaterialTemplateDto => (cr.proposed.values ?? {}) as UpdateMaterialTemplateDto;

function nameRows(names: TemplateNames): ChangeRow[] {
  const rows: ChangeRow[] = [{ key: 'label', label: 'Ürün türü', before: null, after: namesLabel(names) }];
  for (const [k, v] of Object.entries(names ?? {})) {
    if (v === undefined || v === null || v === '') continue;
    rows.push({ key: k, label: NAME_LABELS[k] ?? k, before: null, after: v });
  }
  return rows;
}
