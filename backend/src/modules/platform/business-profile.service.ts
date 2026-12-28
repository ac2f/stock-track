import { writeChanged } from '../../common/utils/update-columns.util';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { CatalogMode, normalizeCatalogMode } from '../../common/shop/catalog-mode';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { GeoService } from '../geo/geo.service';
import { Shop, ShopStatus } from '../shops/entities/shop.entity';
import { UpdateBusinessProfileDto } from './dto/platform.dto';
import { ShopLabel } from './entities/shop-label.entity';
import { LabelsService } from './labels.service';
import { ChangeRequestsService, ChangeRequestView } from '../change-requests/change-requests.service';

/**
 * Onaya giden profil alanları (sistem sahibi onaylayınca uygulanır): işletmenin adı ve kimliği,
 * iletişim, adres, açıklama. Paylaşım/rehber tercihleri, iş kolları ve katalog kipi ANINDA uygulanır.
 */
export const APPROVAL_PROFILE_FIELDS = [
  'name',
  'legalName',
  'contactPerson',
  'phone',
  'email',
  'website',
  'province',
  'district',
  'addressLine',
  'description',
] as const;
export type ApprovalProfileField = (typeof APPROVAL_PROFILE_FIELDS)[number];

export interface BusinessProfileView {
  id: string;
  name: string;
  legalName: string | null;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  province: string | null;
  district: string | null;
  addressLine: string | null;
  description: string | null;
  directoryVisible: boolean;
  shareDebtInfo: boolean;
  shareCustomerInfo: boolean;
  /** Katalog kipi (basit: yalnız ürün türü; ayrıntılı: marka/renk/kalınlık/ebat). */
  catalogMode: CatalogMode;
  labelIds: string[];
  labels: { id: string; name: string }[];
  status: ShopStatus;
  plan: string;
  subscriptionUntil: string | null;
  /** Rehberde görünmek için eksik olanlar (boşsa profil yeterli). */
  missingForDirectory: string[];
  /** Onay bekleyen işletme bilgisi talebi (varsa); onaylanana dek yukarıdaki ESKİ bilgiler geçerlidir. */
  pendingChange?: ChangeRequestView | null;
}

/** İşletmenin kendi profili: iletişim, adres (il/ilçe), etiketler, rehber ve paylaşım tercihleri. */
@Injectable()
export class BusinessProfileService {
  constructor(
    @InjectRepository(Shop) private readonly shops: Repository<Shop>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly geo: GeoService,
    private readonly labels: LabelsService,
    private readonly requests: ChangeRequestsService,
  ) {}

  /**
   * Profil güncellemesi (işletme tarafı). Sistem sahibi her şeyi anında değiştirir. Diğerlerinde
   * kimlik/iletişim/adres alanları (APPROVAL_PROFILE_FIELDS) onaya gider — bekleyen talep varsa
   * onunla birleşir; tercihler (rehber, paylaşım, iş kolu, katalog kipi) anında uygulanır.
   */
  async updateWithApproval(
    shopId: string,
    dto: UpdateBusinessProfileDto,
    actor: { id: string; name: string },
    opts: { canManage: boolean; isOwner: boolean },
  ): Promise<BusinessProfileView> {
    if (opts.isOwner) return this.withPending(await this.update(shopId, dto, true));
    const shop = await this.shops.findOne({ where: { id: shopId } });
    if (!shop) throw new NotFoundException('İşletme bulunamadı.');

    const immediate: UpdateBusinessProfileDto = { ...dto };
    const proposed: Record<string, unknown> = {};
    for (const f of APPROVAL_PROFILE_FIELDS) {
      if (dto[f] !== undefined) proposed[f] = dto[f];
      delete immediate[f];
    }
    if (dto.province !== undefined || dto.district !== undefined) {
      // İl/ilçe talep anında listedeki yazıma çözülür (geçersizse talep açılmaz).
      const loc = this.resolveLocation(shop, dto);
      proposed.province = loc.province;
      proposed.district = loc.district;
    }
    // Tercihler önce: geçersizse (ör. rehber için eksik bilgi) hiçbir talep açılmaz.
    const hasImmediate = Object.values(immediate).some((v) => v !== undefined);
    if (hasImmediate) await this.update(shopId, immediate, opts.canManage);
    if (Object.keys(proposed).length) {
      const snapshot: Record<string, unknown> = {};
      for (const f of Object.keys(proposed)) snapshot[f] = currentProfileValue(shop, f as ApprovalProfileField);
      await this.requests.submit({
        shopId,
        type: 'business_info',
        title: 'İşletme bilgileri değişikliği',
        proposed: { profile: proposed },
        snapshot: { profile: snapshot },
        actor,
        strategy: 'merge',
      });
    }
    return this.withPending(await this.get(shopId));
  }

  /** Görünüme bekleyen işletme bilgisi talebini ekler. */
  async withPending(view: BusinessProfileView): Promise<BusinessProfileView> {
    const pending = await this.requests.pendingForShop(view.id);
    return { ...view, pendingChange: pending.find((r) => r.type === 'business_info') ?? null };
  }

  /** Onaylanan işletme bilgisi talebinin profil bölümünü uygular (yalnız onay uygulayıcısı çağırır). */
  async applyApproved(shopId: string, profile: Record<string, unknown>): Promise<void> {
    const dto: UpdateBusinessProfileDto = {};
    for (const f of APPROVAL_PROFILE_FIELDS) {
      if (profile[f] !== undefined) (dto as Record<string, unknown>)[f] = profile[f];
    }
    // İki ilde aynı adlı ilçe olur ("Merkez"): il değişip ilçenin adı aynı kalınca ilçe talepte yer almaz, yerinde kalmalı.
    if (dto.province && dto.district === undefined) {
      const shop = await this.shops.findOne({ where: { id: shopId } });
      if (shop?.district && this.geo.canonicalDistrict(dto.province, shop.district)) dto.district = shop.district;
    }
    if (Object.keys(dto).length) await this.update(shopId, dto, true);
  }

  /** Talepteki alanların ŞU ANKİ değerleri (çakışma denetimi). */
  async currentProfile(shopId: string, fields: string[]): Promise<Record<string, unknown>> {
    const shop = await this.shops.findOne({ where: { id: shopId } });
    if (!shop) throw new NotFoundException('İşletme bulunamadı.');
    const out: Record<string, unknown> = {};
    for (const f of fields) out[f] = currentProfileValue(shop, f as ApprovalProfileField);
    return out;
  }

  async get(shopId: string): Promise<BusinessProfileView> {
    const shop = await this.shops.findOne({ where: { id: shopId } });
    if (!shop) throw new NotFoundException('İşletme bulunamadı.');
    const rows: { id: string; name: string }[] = await this.dataSource.query(
      `SELECT bl.id, bl.name FROM shop_labels sl
         JOIN business_labels bl ON bl.id = sl.label_id AND bl.deleted_at IS NULL
        WHERE sl.shop_id = $1 ORDER BY bl.sort_order, bl.name`,
      [shopId],
    );
    return this.view(shop, rows);
  }

  /**
   * `canManage`: işletme yöneticisi ya da sistem sahibi. Katalog kipini yalnız o değiştirir; ayar yazma izni
   * olan çalışan diğer profil alanlarını değiştirebilir ama kipi değiştiremez.
   */
  async update(
    shopId: string,
    dto: UpdateBusinessProfileDto,
    canManage = false,
  ): Promise<BusinessProfileView> {
    const shop = await this.shops.findOne({ where: { id: shopId } });
    if (!shop) throw new NotFoundException('İşletme bulunamadı.');
    if (dto.catalogMode !== undefined && dto.catalogMode !== shop.catalogMode && !canManage) {
      throw new ForbiddenException('Katalog kipini yalnız işletme yöneticisi değiştirebilir.');
    }

    const before = { ...shop };
    const { province, district } = this.resolveLocation(shop, dto);

    if (dto.name !== undefined) shop.name = dto.name;
    if (dto.legalName !== undefined) shop.legalName = dto.legalName;
    if (dto.contactPerson !== undefined) shop.contactPerson = dto.contactPerson;
    if (dto.phone !== undefined) shop.phone = dto.phone;
    if (dto.email !== undefined) shop.email = dto.email;
    if (dto.website !== undefined) shop.website = dto.website;
    if (dto.addressLine !== undefined) shop.addressLine = dto.addressLine;
    if (dto.description !== undefined) shop.description = dto.description;
    shop.province = province;
    shop.district = district;
    if (dto.shareDebtInfo !== undefined) shop.shareDebtInfo = dto.shareDebtInfo;
    if (dto.shareCustomerInfo !== undefined) shop.shareCustomerInfo = dto.shareCustomerInfo;
    if (dto.catalogMode !== undefined) shop.catalogMode = normalizeCatalogMode(dto.catalogMode);

    let labelIds: string[] | undefined;
    if (dto.labelIds !== undefined) {
      labelIds = [...new Set(dto.labelIds)];
      await this.labels.assertUsable(labelIds);
    }

    if (dto.directoryVisible !== undefined) shop.directoryVisible = dto.directoryVisible;
    if (shop.directoryVisible) {
      const currentLabels = labelIds ?? (await this.get(shopId)).labelIds;
      const missing = this.missing(shop, currentLabels.length);
      if (missing.length) {
        throw new BadRequestException(`Rehberde görünmek için şunları doldurun: ${missing.join(', ')}.`);
      }
    }

    await this.dataSource.transaction(async (m) => {
      await writeChanged(m.getRepository(Shop), before, shop);
      if (labelIds) {
        await m.delete(ShopLabel, { shopId });
        for (const labelId of labelIds) await m.save(m.create(ShopLabel, { shopId, labelId }));
      }
    });
    // (Bellekteki kip ve dükkânın önbelleği, bir sonraki istekte erişim çözülürken tazelenir:
    // ShopAccessService.resolve.)
    return this.get(shopId);
  }

  /** İl/ilçe: listedeki yazıma çözülür; ilçe o ile ait olmalı. */
  private resolveLocation(
    shop: Shop,
    dto: Pick<UpdateBusinessProfileDto, 'province' | 'district'>,
  ): { province: string | null; district: string | null } {
    let province = shop.province ?? null;
    let district = shop.district ?? null;
    if (dto.province !== undefined || dto.district !== undefined) {
      const provIn = dto.province !== undefined ? dto.province : province;
      if (!provIn) {
        province = null;
        district = null;
      } else {
        const canon = this.geo.canonicalProvince(provIn);
        if (!canon) throw new BadRequestException('İl listeden seçilmelidir.');
        province = canon;
        const distIn = dto.district !== undefined ? dto.district : dto.province !== undefined ? null : district;
        if (distIn) {
          const dcanon = this.geo.canonicalDistrict(canon, distIn);
          if (!dcanon) throw new BadRequestException(`"${canon}" iline ait bir ilçe seçin.`);
          district = dcanon;
        } else {
          district = null;
        }
      }
    }
    return { province, district };
  }

  private missing(shop: Shop, labelCount: number): string[] {
    const out: string[] = [];
    if (!shop.province) out.push('il');
    if (!shop.district) out.push('ilçe');
    if (!shop.phone && !shop.email) out.push('telefon ya da e-posta');
    if (labelCount === 0) out.push('en az bir iş kolu');
    return out;
  }

  private view(shop: Shop, labels: { id: string; name: string }[]): BusinessProfileView {
    return {
      id: shop.id,
      name: shop.name,
      legalName: shop.legalName ?? null,
      contactPerson: shop.contactPerson ?? null,
      phone: shop.phone ?? null,
      email: shop.email ?? null,
      website: shop.website ?? null,
      province: shop.province ?? null,
      district: shop.district ?? null,
      addressLine: shop.addressLine ?? null,
      description: shop.description ?? null,
      directoryVisible: shop.directoryVisible,
      shareDebtInfo: shop.shareDebtInfo,
      shareCustomerInfo: shop.shareCustomerInfo,
      catalogMode: normalizeCatalogMode(shop.catalogMode),
      labelIds: labels.map((l) => l.id),
      labels,
      status: shop.status,
      plan: shop.plan,
      subscriptionUntil: shop.subscriptionUntil ?? null,
      missingForDirectory: this.missing(shop, labels.length),
    };
  }
}

/** Profil alanının kayıttaki değeri (boşlar null). */
function currentProfileValue(shop: Shop, f: ApprovalProfileField): unknown {
  const v = (shop as unknown as Record<string, unknown>)[f];
  return v === undefined || v === '' ? null : v;
}
