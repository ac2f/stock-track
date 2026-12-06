import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserRole } from '../../common/enums/user-role.enum';
import { ShopContext } from '../../common/shop/shop-context';
import {
  fullPermissions,
  normalizePermissions,
  ShopPermissions,
} from '../../common/shop/shop-permissions';
import { allFeatures, resolveFeatures, ShopFeatures } from '../../common/shop/shop-features';
import { CacheGroup, GLOBAL_SCOPE } from '../../common/cache/cache.groups';
import { CacheService } from '../../common/cache/cache.service';
import { ShopMember } from './entities/shop-member.entity';
import { Shop, ShopStatus } from './entities/shop.entity';
import { CatalogMode, normalizeCatalogMode, rememberCatalogMode } from '../../common/shop/catalog-mode';
import { LicenseService } from '../licensing/license.service';

/** Bir kullanıcının bir dükkândaki çözülmüş erişimi. */
export interface ShopAccessInfo {
  shopId: string;
  shopName: string;
  shopActive: boolean;
  /** Hesap durumu (kiralama): yalnız 'active' hesaba girilir (sistem sahibi hariç). */
  status: ShopStatus;
  /** Kiralamanın son günü (YYYY-AA-GG) ya da süresiz (null). */
  subscriptionUntil: string | null;
  /** Kiralama süresi dolmuş: veriler görülür, yazılamaz. İstek anında hesaplanır. */
  expired: boolean;
  /** Sistem sahibi: her dükkânda her şeye erişir. */
  isOwner: boolean;
  isAdmin: boolean;
  permissions: ShopPermissions;
  /** Sistem sahibinin bu işletmeye açtığı özellikler (sistem sahibi için hepsi açık). */
  features: ShopFeatures;
  /** Katalog kipi: basit (yalnız tür) ya da ayrıntılı (bkz. common/shop/catalog-mode.ts). */
  catalogMode: CatalogMode;
}

/** Kiralama bitiş günü (dahil) geçti mi? Boş = süresiz. */
export function isExpired(until: string | null | undefined, now: Date = new Date()): boolean {
  if (!until) return false;
  return now.toISOString().slice(0, 10) > String(until).slice(0, 10);
}

/** Oturumdaki kullanıcı için asgari kimlik. */
export interface ShopActor {
  id: string;
  role: string;
}

/** Arayüze dönen dükkân listesi satırı. */
export interface ShopSummary {
  id: string;
  name: string;
  isActive: boolean;
  status: ShopStatus;
  plan: string;
  subscriptionUntil: string | null;
  expired: boolean;
  isAdmin: boolean;
  permissions: ShopPermissions;
  features: ShopFeatures;
  catalogMode: CatalogMode;
}

/**
 * Kim hangi dükkâna, hangi izinle girebilir? Her istekte guard tarafından
 * çağrılır; izin değişikliği bir sonraki istekte geçerli olur (oturumu
 * yenilemek gerekmez).
 */
@Injectable()
export class ShopAccessService {
  private readonly logger = new Logger(ShopAccessService.name);

  constructor(
    @InjectRepository(Shop) private readonly shops: Repository<Shop>,
    @InjectRepository(ShopMember) private readonly members: Repository<ShopMember>,
    private readonly cache: CacheService,
    @Optional() private readonly license?: LicenseService,
  ) {}

  /** Kurulum lisansının izin vermediği özellikler kapanır (önbellek sonrası: lisans değişince hemen geçerli). */
  private mask(features: ShopFeatures): ShopFeatures {
    return this.license ? this.license.maskFeatures(features) : features;
  }

  static isOwner(actor: ShopActor): boolean {
    return actor.role === UserRole.OWNER;
  }

  /**
   * Her istekte çağrılır (guard). Sonuç önbelleğe alınır; dükkân ya da üyelik
   * kaydına yazılınca ('access' grubu) kendiliğinden silinir → izin değişikliği
   * yine bir sonraki istekte geçerli olur. Hatalar (yetkisiz) saklanmaz.
   */
  async resolve(actor: ShopActor, shopId: string): Promise<ShopAccessInfo> {
    if (!ShopContext.isUuid(shopId)) {
      throw new BadRequestException('Geçersiz dükkân seçimi.');
    }
    const info = await this.cache.wrap(
      GLOBAL_SCOPE,
      CacheGroup.ACCESS,
      `resolve:${actor.role}:${actor.id}:${shopId}`,
      300,
      () => this.resolveUncached(actor, shopId),
    );
    // Ad üreten (eşzamanlı) kod kipi bellekten okur: her istekte tazelenir (kip değişince erişim önbelleği
    // silinir). Kip değiştiyse dükkânın önbellekteki yanıtları eski adları taşır: hepsi silinir. (Yerel
    // sunucuda eşitlemeyle gelen kip değişikliği de böyle yakalanır.)
    if (rememberCatalogMode(info.shopId, info.catalogMode)) {
      await this.cache.invalidateMany(Object.values(CacheGroup).map((g) => [info.shopId, g] as const));
    }
    // "Süresi doldu mu" günün saatine bağlıdır: önbellekte değil, her istekte hesaplanır.
    return { ...info, expired: isExpired(info.subscriptionUntil), features: this.mask(info.features) };
  }

  private async resolveUncached(actor: ShopActor, shopId: string): Promise<ShopAccessInfo> {
    const shop = await this.shops.findOne({ where: { id: shopId } });
    if (!shop) throw new ForbiddenException('Dükkân bulunamadı.');

    if (ShopAccessService.isOwner(actor)) {
      return this.info(shop, true, true, fullPermissions());
    }
    if (!shop.isActive) throw new ForbiddenException('Bu dükkân kapatılmış.');
    if (shop.status === 'pending') {
      throw new ForbiddenException('Kaydınız yönetici onayı bekliyor. Onaylandığında giriş yapabilirsiniz.');
    }
    if (shop.status === 'suspended') {
      throw new ForbiddenException('Hesabınız askıya alınmış. Lütfen yönetici ile iletişime geçin.');
    }
    const member = await this.members.findOne({ where: { shopId, userId: actor.id } });
    if (!member) throw new ForbiddenException('Bu dükkâna erişiminiz yok.');
    return this.info(shop, false, member.isAdmin, normalizePermissions(member.permissions));
  }

  /**
   * Bir dükkânın özellikleri (oturumsuz çağıranlar için: Corel anahtarı, zamanlanmış
   * görevler). Dükkân yoksa/silinmişse hepsi kapalıdır. Dükkân kaydına yazılınca
   * ('access' grubu) önbellek kendiliğinden silinir.
   */
  async featuresOf(shopId: string): Promise<ShopFeatures> {
    if (!ShopContext.isUuid(shopId)) return resolveFeatures({ corel: false, network: false, directory: false, trade: false });
    const features = await this.cache.wrap(GLOBAL_SCOPE, CacheGroup.ACCESS, `features:${shopId}`, 300, async () => {
      const shop = await this.shops.findOne({ where: { id: shopId } });
      return shop && shop.isActive && shop.status === 'active'
        ? resolveFeatures(shop.features)
        : resolveFeatures({ corel: false, network: false, directory: false, trade: false });
    });
    return this.mask(features);
  }

  /** Kullanıcının girebildiği dükkânlar (sistem sahibi: hepsi). */
  async listFor(actor: ShopActor): Promise<ShopSummary[]> {
    if (ShopAccessService.isOwner(actor)) {
      const all = await this.shops.find({ order: { createdAt: 'ASC' } });
      return all.map((s) => ({
        id: s.id,
        name: s.name,
        isActive: s.isActive,
        status: s.status,
        plan: s.plan,
        subscriptionUntil: s.subscriptionUntil ?? null,
        expired: isExpired(s.subscriptionUntil),
        isAdmin: true,
        permissions: fullPermissions(),
        // Sistem sahibi her özelliği kullanabilir; işletmeye ne açıldığını Platform ekranında görür.
        features: this.mask(allFeatures()),
        catalogMode: normalizeCatalogMode(s.catalogMode),
      }));
    }
    const rows = await this.members.find({
      where: { userId: actor.id },
      relations: { shop: true },
    });
    return rows
      .filter((m) => m.shop && m.shop.isActive && !m.shop.deletedAt)
      .sort((a, b) => a.shop!.createdAt.getTime() - b.shop!.createdAt.getTime())
      .map((m) => ({
        id: m.shopId,
        name: m.shop!.name,
        isActive: m.shop!.isActive,
        status: m.shop!.status,
        plan: m.shop!.plan,
        subscriptionUntil: m.shop!.subscriptionUntil ?? null,
        expired: isExpired(m.shop!.subscriptionUntil),
        isAdmin: m.isAdmin,
        permissions: normalizePermissions(m.permissions),
        features: this.mask(resolveFeatures(m.shop!.features)),
        catalogMode: normalizeCatalogMode(m.shop!.catalogMode),
      }));
  }

  /**
   * İstekte dükkân seçilmemişse: kullanıcının tek dükkânı varsa o, yoksa
   * seçim istenir. (Eski istemciler ve tek dükkânlı kurulumlar için.)
   */
  async implicitShopId(actor: ShopActor): Promise<string> {
    const shops = (await this.listFor(actor)).filter((s) => s.isActive);
    if (shops.length === 1) return shops[0].id;
    if (!shops.length) throw new ForbiddenException('Hiçbir dükkâna erişiminiz yok.');
    throw new BadRequestException('Dükkân seçilmedi (X-Shop-Id başlığı).');
  }

  /** Açık dükkânlar, açılış sırasıyla. */
  activeShops(): Promise<Shop[]> {
    return this.shops.find({ where: { isActive: true }, order: { createdAt: 'ASC' } });
  }

  /**
   * Zamanlanmış görevler için: `fn`'i her açık dükkânda, o dükkânın
   * bağlamında sırayla çalıştırır. Bir dükkândaki hata diğerlerini durdurmaz.
   */
  async forEachShop(label: string, fn: (shop: Shop) => Promise<void>): Promise<void> {
    for (const shop of await this.activeShops()) {
      try {
        await ShopContext.forShop(shop.id, () => fn(shop));
      } catch (err) {
        this.logger.warn(`${label} "${shop.name}" dükkânında başarısız: ${(err as Error).message}`);
      }
    }
  }

  private info(
    shop: Shop,
    isOwner: boolean,
    isAdmin: boolean,
    permissions: ShopPermissions,
  ): ShopAccessInfo {
    return {
      shopId: shop.id,
      shopName: shop.name,
      shopActive: shop.isActive,
      status: shop.status,
      subscriptionUntil: shop.subscriptionUntil ?? null,
      expired: false,
      isOwner,
      isAdmin,
      permissions,
      features: isOwner ? allFeatures() : resolveFeatures(shop.features),
      catalogMode: normalizeCatalogMode(shop.catalogMode),
    };
  }
}
