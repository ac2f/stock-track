import { DedupeReport, DuplicateGroup } from './catalog-dedupe.service';
import { AsyncLocalStorage } from 'async_hooks';
import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { normalizeCatalogMode } from '../../../common/shop/catalog-mode';
import { ShopContext } from '../../../common/shop/shop-context';
import { UserRole } from '../../../common/enums/user-role.enum';
import type { PendingStrategy } from '../../change-requests/change-request.types';
import { ChangeRequestsService, ChangeRequestView } from '../../change-requests/change-requests.service';
import { normalizeName, normalizeNumber, templateKey } from '../catalog-key.util';
import { CreateMaterialCategoryDto } from '../dto/create-material-category.dto';
import { CreateMaterialTemplateDto } from '../dto/create-material-template.dto';
import { EnsureTemplateDto } from '../dto/ensure-template.dto';
import { MaterialCategoryEntity } from '../entities/material-category.entity';
import { MaterialTemplate } from '../entities/material-template.entity';

/** Onaydan geçen kod (uygulayıcılar) yeniden onaya takılmasın diye. */
const bypassStore = new AsyncLocalStorage<boolean>();

/** Adlarla tarif edilen ürün türü (stok/teklif içinden "kaydet ve kullan", toplu giriş, işletmeler arası alım). */
export type TemplateNames = Pick<
  EnsureTemplateDto,
  | 'categoryName'
  | 'measurementType'
  | 'brandName'
  | 'colorName'
  | 'colorCode'
  | 'thicknessMm'
  | 'sheetWidthMm'
  | 'sheetHeightMm'
  | 'variant'
>;

/**
 * Ürün türü açılması gerekti ama işletme ayrıntılı katalog kipinde ve onay gerekiyor. Stok
 * girişi bu hatayı yakalayıp talep açar (PlateIntakeService).
 */
export class CatalogApprovalNeeded extends Error {
  constructor(readonly names: TemplateNames) {
    super('Ürün türü onay gerektiriyor.');
    this.name = 'CatalogApprovalNeeded';
  }
}

/** Basit katalog: yalnız katalogda olmayan malzeme türü (kategori) onay gerektirir. */
export class CategoryApprovalNeeded extends Error {
  constructor(
    readonly categoryName: string,
    readonly measurementType?: EnsureTemplateDto['measurementType'],
  ) {
    super('Malzeme türü onay gerektiriyor.');
    this.name = 'CategoryApprovalNeeded';
  }
}

interface CatalogSubmit {
  type:
    | 'catalog_category_create'
    | 'catalog_category_rename'
    | 'catalog_category_delete'
    | 'catalog_template_create'
    | 'catalog_template_update'
    | 'catalog_template_delete'
    | 'catalog_template_merge'
    | 'catalog_dedupe'
    | 'catalog_template_review';
  subjectKey: string;
  title: string;
  proposed: Record<string, unknown>;
  snapshot: Record<string, unknown>;
  reason?: string;
  /** Varsayılan: aynı kayıt için ikinci talep açılmaz, bekleyen döner. */
  strategy?: PendingStrategy;
}

/** Onaya gönderilen katalog değişikliğinin yanıtı (HTTP 202). */
export interface PendingApprovalResponse {
  pendingApproval: true;
  message: string;
  changeRequest: ChangeRequestView;
}

/** Adlardan okunur özet: "Pleksi · Akpolimer · Beyaz 1001 · 3 mm · 2050×3050 · Dökme". */
export function namesLabel(n: TemplateNames): string {
  const num = (v: unknown) => (v == null || v === '' ? null : Number(v));
  const th = num(n.thicknessMm);
  const w = num(n.sheetWidthMm);
  const h = num(n.sheetHeightMm);
  return [
    n.categoryName?.trim(),
    n.brandName?.trim(),
    [n.colorName?.trim(), n.colorCode?.trim()].filter(Boolean).join(' '),
    th != null ? `${th} mm` : null,
    w != null && h != null ? `${w}×${h}` : null,
    n.variant?.trim(),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Adlarla tarif edilen türün tekilleştirme anahtarı (aynı tür için ikinci talep açılmaz). */
export function namesKey(n: TemplateNames): string {
  const num = (v: unknown) => (v == null || v === '' ? '' : normalizeNumber(Number(v)));
  return [
    'names',
    normalizeName(n.categoryName),
    normalizeName(n.brandName),
    normalizeName(n.colorName),
    normalizeName(n.colorCode),
    num(n.thicknessMm),
    num(n.sheetWidthMm),
    num(n.sheetHeightMm),
    normalizeName(n.variant),
  ].join('|');
}

/** Talepte saklanacak ad alanları (boşlar atılır). */
function cleanNames(n: TemplateNames): TemplateNames {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(n)) {
    if (v === undefined || v === null) continue;
    if (typeof v === 'string' && !v.trim()) continue;
    out[k] = typeof v === 'string' ? v.trim() : v;
  }
  return out as TemplateNames;
}

/**
 * Katalog değişikliklerinin sistem sahibi onayına gitmesi (sistem sahibinin kendi işlemleri hariç).
 *
 * İki katalog kipinde de (`categoryRequired`): malzeme türü (kategori) ekleme, adını değiştirme ve silme.
 * Yalnız `catalog_mode = 'detailed'` işletmede (`required`) ayrıca:
 *  - ürün türü ekleme (marka/renk/ebat/kalınlık adları talebin parçasıdır), düzenleme, silme ve birleştirme.
 * Marka/renk/ebat/kalınlık sözlüklerine tek başına kayıt eklemek onaysızdır: tek başına seçilebilir
 * bir ürün oluşturmazlar; ürün türü olarak kullanılmaları zaten onaydan geçer.
 *
 * Basit kipte var olan bir malzeme türünün altına ürün türü açmak onaysızdır (docs/PLATFORM.md › Onay akışları).
 */
@Injectable()
export class CatalogApprovalGate {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly requests: ChangeRequestsService,
  ) {}

  /** `fn`'i onay denetimi olmadan çalıştırır (onaylanmış talebin uygulanması). */
  static bypass<T>(fn: () => T): T {
    return bypassStore.run(true, fn);
  }

  /**
   * Bu dükkânda, bu kullanıcı için katalog ekleme/silme onay gerektiriyor mu?
   * `actorId` verilmezse oturumdaki kullanıcı (dükkân bağlamından) alınır.
   */
  async required(actorId?: string | null): Promise<boolean> {
    if (bypassStore.getStore()) return false;
    const shopId = ShopContext.shopId();
    if (!shopId) return false;
    const [shop]: { catalog_mode: string }[] = await this.dataSource.query(
      `SELECT catalog_mode FROM shops WHERE id = $1`,
      [shopId],
    );
    if (normalizeCatalogMode(shop?.catalog_mode) !== 'detailed') return false;
    return !(await this.isSystemOwner(actorId));
  }

  /** Malzeme türü (kategori) ekleme, ad değiştirme ve silme: katalog kipinden bağımsız onay gerekir. */
  async categoryRequired(actorId?: string | null): Promise<boolean> {
    if (bypassStore.getStore() || !ShopContext.shopId()) return false;
    return !(await this.isSystemOwner(actorId));
  }

  /** Sistem sahibi kendi işlemlerinde onaydan muaftır. */
  private async isSystemOwner(actorId?: string | null): Promise<boolean> {
    const uid = actorId ?? ShopContext.current()?.userId;
    if (!uid) return false;
    const [user]: { role: string }[] = await this.dataSource.query(`SELECT role FROM users WHERE id = $1`, [uid]);
    return user?.role === UserRole.OWNER;
  }

  async submitCategoryCreate(dto: CreateMaterialCategoryDto, reason?: string): Promise<ChangeRequestView> {
    const name = dto.name.trim();
    return this.submit({
      type: 'catalog_category_create',
      subjectKey: `category:${normalizeName(name)}`,
      title: `Yeni malzeme türü: ${name}`,
      proposed: { name, defaultMeasurementType: dto.defaultMeasurementType ?? null },
      snapshot: {},
      reason,
    });
  }

  async submitCategoryRename(category: MaterialCategoryEntity, name: string, reason?: string): Promise<ChangeRequestView> {
    return this.submit({
      type: 'catalog_category_rename',
      // Ad anahtarın parçasıdır: bekleyen talep varken başka bir ad istenirse o da görünür.
      subjectKey: `${category.id}:${normalizeName(name)}`.slice(0, 300),
      title: `Malzeme türü adı: ${category.name} → ${name}`,
      proposed: { categoryId: category.id, name },
      snapshot: { id: category.id, name: category.name },
      reason,
    });
  }

  async submitCategoryDelete(category: MaterialCategoryEntity, reason?: string): Promise<ChangeRequestView> {
    return this.submit({
      type: 'catalog_category_delete',
      subjectKey: category.id,
      title: `Malzeme türü silme: ${category.name}`,
      proposed: { categoryId: category.id, name: category.name },
      snapshot: { id: category.id, name: category.name, updatedAt: iso(category.updatedAt) },
      reason,
    });
  }

  /** Katalog ekranından (kimliklerle) ürün türü ekleme. */
  async submitTemplateCreate(dto: CreateMaterialTemplateDto, label: string, reason?: string): Promise<ChangeRequestView> {
    const { name: _name, ...fields } = dto;
    return this.submit({
      type: 'catalog_template_create',
      subjectKey: `ids:${templateKey(fields)}`,
      title: `Yeni ürün türü: ${label}`,
      proposed: { mode: 'ids', label, template: fields },
      snapshot: {},
      reason,
    });
  }

  /** Adlarla tarif edilen ürün türü (marka/renk/ebat/kalınlık yoksa onayda açılır). */
  async submitTemplateByNames(names: TemplateNames, reason?: string): Promise<ChangeRequestView> {
    const clean = cleanNames(names);
    const label = namesLabel(clean);
    return this.submit({
      type: 'catalog_template_create',
      subjectKey: namesKey(clean),
      title: `Yeni ürün türü: ${label}`,
      proposed: { mode: 'names', label, names: clean },
      snapshot: {},
      reason,
    });
  }

  /**
   * Ürün türü düzenleme: yalnız değişen alanlar saklanır. Aynı tür için bekleyen talep varsa yeni alanlar ona eklenir;
   * eski değerine döndürülen alan talepten düşer. Değişen bir şey kalmazsa null.
   */
  async submitTemplateUpdate(
    template: MaterialTemplate,
    proposed: { values: Record<string, unknown>; text: Record<string, unknown> },
    snapshot: { values: Record<string, unknown>; text: Record<string, unknown> },
  ): Promise<ChangeRequestView | null> {
    return this.submitRaw({
      type: 'catalog_template_update',
      subjectKey: template.id,
      title: `Ürün türü düzenleme: ${template.name}`,
      proposed,
      snapshot,
      strategy: 'merge',
    });
  }

  async submitTemplateDelete(template: MaterialTemplate, plateCount: number, reason?: string): Promise<ChangeRequestView> {
    return this.submit({
      type: 'catalog_template_delete',
      subjectKey: template.id,
      title: `Ürün türü silme: ${template.name}`,
      proposed: { templateId: template.id, name: template.name },
      snapshot: {
        id: template.id,
        name: template.name,
        category: template.category?.name ?? null,
        plateCount,
        updatedAt: iso(template.updatedAt),
      },
      reason,
    });
  }

  async submitTemplateMerge(
    target: MaterialTemplate,
    sources: MaterialTemplate[],
    reason?: string,
  ): Promise<ChangeRequestView> {
    const ids = sources.map((s) => s.id).sort();
    return this.submit({
      type: 'catalog_template_merge',
      subjectKey: `merge:${target.id}:${ids.join(',')}`.slice(0, 300),
      title: `Ürün türü birleştirme: ${sources.map((s) => s.name).join(', ')} → ${target.name}`,
      proposed: { targetId: target.id, sourceIds: ids },
      snapshot: {
        target: { id: target.id, name: target.name },
        sources: sources.map((s) => ({ id: s.id, name: s.name })),
      },
      reason,
    });
  }

  /** Katalog kopya temizliği (malzeme/ürün türü kopyaları silinir): önizleme raporuyla onaya gider. */
  async submitDedupe(report: DedupeReport, reason?: string): Promise<ChangeRequestView> {
    const groups = (list: DuplicateGroup[]) => list.map((g) => ({ label: g.label, keepId: g.keepId, mergeCount: g.mergeIds.length }));
    return this.submit({
      type: 'catalog_dedupe',
      subjectKey: 'dedupe',
      title: `Katalog kopya temizliği: ${report.categories.length} malzeme türü, ${report.templates.length} ürün türü kümesi`,
      proposed: { categories: groups(report.categories), templates: groups(report.templates) },
      snapshot: {},
      reason,
    });
  }

  /**
   * İşletmeler arası alımda alıcıda kendiliğinden açılan ürün türü: tür açılmıştır (veri kaybı yok),
   * sistem sahibi sonradan inceler. Reddedilirse tür pasife alınır; stok kalemleri durur.
   */
  async submitTemplateReview(
    template: { id: string; name: string },
    names: TemplateNames,
    actorId: string | null,
    context: string,
  ): Promise<ChangeRequestView> {
    return this.submit(
      {
        type: 'catalog_template_review',
        subjectKey: template.id,
        title: `Otomatik açılan ürün türü: ${template.name}`,
        proposed: { templateId: template.id, label: template.name, names: cleanNames(names), context },
        snapshot: {},
      },
      actorId,
    );
  }

  private async submit(input: CatalogSubmit, actorId?: string | null): Promise<ChangeRequestView> {
    const request = await this.submitRaw(input, actorId);
    if (!request) throw new ConflictException('Talep açılamadı.');
    return request;
  }

  private async submitRaw(
    input: CatalogSubmit,
    actorId?: string | null,
  ): Promise<ChangeRequestView | null> {
    const shopId = ShopContext.requireShopId();
    const uid = actorId ?? ShopContext.current()?.userId ?? null;
    let name = '';
    if (uid) {
      const [u]: { full_name: string }[] = await this.dataSource.query(`SELECT full_name FROM users WHERE id = $1`, [uid]);
      name = u?.full_name ?? '';
    }
    const { request } = await this.requests.submit({
      shopId,
      type: input.type,
      subjectKey: input.subjectKey,
      title: input.title,
      proposed: input.proposed,
      snapshot: input.snapshot,
      reason: input.reason ?? null,
      actor: { id: uid, name: name || 'Sistem' },
      strategy: input.strategy ?? 'keep',
    });
    return request;
  }
}

/** Onaya gönderildi yanıtı. */
export function pendingResponse(changeRequest: ChangeRequestView, message?: string): PendingApprovalResponse {
  return {
    pendingApproval: true,
    message:
      message ??
      `"${changeRequest.title}" sistem yöneticisinin onayına gönderildi. Onaylanınca katalogda görünür.`,
    changeRequest,
  };
}

function iso(d: Date | string | null | undefined): string | null {
  return d ? new Date(d).toISOString() : null;
}
