import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { UserRole } from '../../common/enums/user-role.enum';
import { ShopContext } from '../../common/shop/shop-context';
import {
  fullPermissions,
  normalizePermissions,
  ShopPermissions,
} from '../../common/shop/shop-permissions';
import { allFeatures, noFeatures, resolveFeatures, ShopFeatures } from '../../common/shop/shop-features';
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
  /** own: kendi işletmesi · member: çalıştığı · platform: yalnız sistem sahibi olduğu için girebildiği. */
  relation: ShopRelation;
}

export type ShopRelation = 'own' | 'member' | 'platform';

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

  /**
   * Platformda değiştirilmiş özellik varsayılanları (system_settings.advanced_finance). İşletmenin kendi
   * değeri varsa o geçer (resolveFeatures). 'access' grubunda önbelleğe alınır; system_settings yazılınca silinir.
   */
  private async platformDefaults(): Promise<Partial<ShopFeatures>> {
    return this.cache.wrap(GLOBAL_SCOPE, CacheGroup.ACCESS, 'platform-defaults', 300, async () => {
      try {
        const rows: { advanced_finance: boolean }[] = await this.shops.manager.query(
          `SELECT advanced_finance FROM system_settings WHERE deleted_at IS NULL ORDER BY created_at ASC LIMIT 1`,
        );
        return { advancedFinance: !!rows[0]?.advanced_finance };
      } catch {
        return { advancedFinance: false };
      }
    });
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
      return this.info(shop, true, true, fullPermissions(), await this.platformDefaults());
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
    return this.info(shop, false, member.isAdmin, normalizePermissions(member.permissions), await this.platformDefaults());
  }

  /**
   * Bir dükkânın özellikleri (oturumsuz çağıranlar için: Corel anahtarı, zamanlanmış
   * görevler). Dükkân yoksa/silinmişse hepsi kapalıdır. Dükkân kaydına yazılınca
   * ('access' grubu) önbellek kendiliğinden silinir.
   */
  async featuresOf(shopId: string): Promise<ShopFeatures> {
    if (!ShopContext.isUuid(shopId)) return noFeatures();
    const features = await this.cache.wrap(GLOBAL_SCOPE, CacheGroup.ACCESS, `features:${shopId}`, 300, async () => {
      const shop = await this.shops.findOne({ where: { id: shopId } });
      return shop && shop.isActive && shop.status === 'active'
        ? resolveFeatures(shop.features, await this.platformDefaults())
        : noFeatures();
    });
    return this.mask(features);
  }

  /**
   * Gelişmiş mali özellikler (KDV, belge numarası, kredi limiti…) bu işletmede açık mı?
   * `manager` verilirse (çağıran transaction içinde) değer AYNI bağlantıdan okunur: transaction açıkken
   * havuzdan ikinci bağlantı beklemek yoğun anda havuzu kilitler (bkz. FiscalService.finance).
   */
  async advancedFinanceOf(shopId: string, manager?: EntityManager): Promise<boolean> {
    if (!manager) return (await this.featuresOf(shopId)).advancedFinance;
    const rows: { own: string | null; platform: boolean | null }[] = await manager.query(
      `SELECT s.features ->> 'advancedFinance' AS own,
              (SELECT advanced_finance FROM system_settings WHERE deleted_at IS NULL ORDER BY created_at ASC LIMIT 1) AS platform
         FROM shops s WHERE s.id = $1 AND s.is_active = true AND s.status = 'active'`,
      [shopId],
    );
    if (!rows[0]) return false;
    const on = rows[0].own != null ? rows[0].own === 'true' : !!rows[0].platform;
    return this.mask({ ...noFeatures(), advancedFinance: on }).advancedFinance;
  }

  /** Dükkân → sahibi bu kullanıcı mı, sahibi hiç yazılmamış mı, üyesi mi? (Şubede ana dükkânın sahibi geçer.) */
  private async relations(actor: ShopActor): Promise<(shopId: string) => ShopRelation> {
    const platform = ShopAccessService.isOwner(actor);
    try {
      const rows: { id: string; own: boolean | null; orphan: boolean; member: boolean }[] = await this.shops.manager.query(
        `SELECT s.id, o.user_id = $1 AS own, o.id IS NULL AS orphan,
                EXISTS (SELECT 1 FROM shop_members m WHERE m.shop_id = s.id AND m.user_id = $1) AS member
           FROM shops s LEFT JOIN shops p ON p.id = s.parent_shop_id
           LEFT JOIN business_owners o ON o.id = COALESCE(p.owner_id, s.owner_id) AND o.deleted_at IS NULL
          WHERE s.deleted_at IS NULL AND ($2 OR o.user_id = $1)`,
        [actor.id, platform],
      );
      const map = new Map(rows.map((r) => [r.id, r]));
      return (id) => {
        const r = map.get(id);
        if (!platform) return r?.own ? 'own' : 'member';
        // Sahibi yazılmamış işletme (ör. yeni açılan, yerel sunucu) sistem sahibinindir.
        if (!r || r.own || r.orphan) return 'own';
        return r.member ? 'member' : 'platform';
      };
    } catch {
      return () => (platform ? 'own' : 'member');
    }
  }

  /** Kullanıcının girebildiği dükkânlar (sistem sahibi: hepsi; kendisinin olmayanlar `relation: 'platform'`). */
  async listFor(actor: ShopActor): Promise<ShopSummary[]> {
    const relation = await this.relations(actor);
    if (ShopAccessService.isOwner(actor)) {
      const defaults = await this.platformDefaults();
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
        // İstisna: gelişmiş mali özellikler işletmede kapalıysa sahibe de kapalı görünür (belge/arayüz tutarlı olsun).
        features: this.mask({
          ...allFeatures(),
          advancedFinance: resolveFeatures(s.features, defaults).advancedFinance,
        }),
        catalogMode: normalizeCatalogMode(s.catalogMode),
        relation: relation(s.id),
      }));
    }
    const defaults = await this.platformDefaults();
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
        features: this.mask(resolveFeatures(m.shop!.features, defaults)),
        catalogMode: normalizeCatalogMode(m.shop!.catalogMode),
        relation: relation(m.shopId),
      }));
  }

  /**
   * İstekte dükkân seçilmemişse: kullanıcının tek dükkânı varsa o, yoksa
   * seçim istenir. (Eski istemciler ve tek dükkânlı kurulumlar için.)
   */
  async implicitShopId(actor: ShopActor): Promise<string> {
    const shops = (await this.listFor(actor)).filter((s) => s.isActive && s.relation !== 'platform');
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
    defaults: Partial<ShopFeatures> = {},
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
      features: isOwner
        ? { ...allFeatures(), advancedFinance: resolveFeatures(shop.features, defaults).advancedFinance }
        : resolveFeatures(shop.features, defaults),
      catalogMode: normalizeCatalogMode(shop.catalogMode),
    };
  }
}
