import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectDataSource } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { DataSource } from 'typeorm';
import { UserRole } from '../../common/enums/user-role.enum';
import { ShopContext } from '../../common/shop/shop-context';
import { fullPermissions } from '../../common/shop/shop-permissions';
import { seedShopDefaults } from '../../database/seed';
import { AuthResult, AuthService } from '../auth/auth.service';
import { IdentityService } from '../identity/identity.service';
import { LicenseService } from '../licensing/license.service';
import { GeoService } from '../geo/geo.service';
import { ShopMember } from '../shops/entities/shop-member.entity';
import { Shop } from '../shops/entities/shop.entity';
import { User } from '../users/entities/user.entity';
import { canAdd } from '../../common/licensing/limits';
import { LimitsService } from '../licensing/limits.service';
import { isExpired, ShopAccessService, type ShopActor } from '../shops/shop-access.service';
import type { AddBusinessDto } from './dto/owner.dto';
import { BusinessOwner } from './entities/business-owner.entity';
import { OwnersService } from './owners.service';
import { RegisterBusinessDto } from './dto/platform.dto';
import { ShopLabel } from './entities/shop-label.entity';
import { LegalService } from '../legal/legal.service';
import { LabelsService } from './labels.service';
import { PlatformSettingsService } from './platform-settings.service';

export interface RegistrationResult {
  /** pending: yönetici onayı bekliyor; active: hemen kullanılabilir. */
  status: 'pending' | 'active';
  message: string;
  shop: { id: string; name: string };
  /** Yalnız active iken: kayıt biter bitmez oturum açılır. */
  auth?: AuthResult;
}

export interface BusinessRegisteredEvent {
  shopId: string;
  shopName: string;
  ownerName: string;
  email: string;
  phone: string;
  province: string;
  district: string;
  status: 'pending' | 'active';
}

const SALT_ROUNDS = 10;

const todayPlus = (days: number): string => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** Yeni işletme onaysız açılır mı? `mine`: sahibin bütün dükkânları (şubeler dahil); `limit`: paketin şube hakkı (null: sınırsız). */
export function opensDirectly(
  ownerStatus: string,
  mine: Pick<Shop, 'status' | 'subscriptionUntil' | 'isActive'>[],
  limit: number | null,
): boolean {
  if (ownerStatus !== 'approved' || !mine.length) return false;
  if (mine.some((s) => s.status !== 'active' || isExpired(s.subscriptionUntil))) return false;
  // İlk işletme sayılmaz; şubeler ve diğer işletmeler aynı hakkı kullanır.
  return canAdd(limit, mine.length - 1);
}

/**
 * Herkese açık işletme kaydı: işletme kendi BOŞ sistemiyle başlar (kendi
 * deposu, kataloğu, ayarları, müşterileri) ve yalnız kendi verisini görür.
 * Kayıt açık/kapalı, onaylı/onaysız ve deneme süresi platform ayarlarındandır.
 */
@Injectable()
export class RegistrationService {
  private readonly logger = new Logger(RegistrationService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly settings: PlatformSettingsService,
    private readonly geo: GeoService,
    private readonly labels: LabelsService,
    private readonly auth: AuthService,
    private readonly identity: IdentityService,
    private readonly events: EventEmitter2,
    private readonly license: LicenseService,
    private readonly legal: LegalService,
    private readonly limits: LimitsService,
    private readonly owners: OwnersService,
  ) {}

  async register(dto: RegisterBusinessDto): Promise<RegistrationResult> {
    const cfg = await this.settings.get();
    if (!cfg.registrationOpen) {
      throw new ForbiddenException('Yeni işletme kaydı şu an kapalı. Lütfen yönetici ile iletişime geçin.');
    }

    const province = this.geo.canonicalProvince(dto.province);
    if (!province) throw new BadRequestException('İl listeden seçilmelidir.');
    const district = this.geo.canonicalDistrict(province, dto.district);
    if (!district) throw new BadRequestException(`"${province}" iline ait bir ilçe seçin.`);
    await this.labels.assertUsable(dto.labelIds);
    // Yayımlanmış zorunlu yasal metinlerin hepsi kabul edilmeli (sürümleri kayda yazılır).
    await this.legal.assertRegistrationAccepted(dto.acceptedLegal);

    const email = dto.email.trim().toLowerCase();
    const taken: unknown[] = await this.dataSource.query(`SELECT 1 FROM users WHERE lower(email) = $1 LIMIT 1`, [email]);
    if (taken.length) {
      throw new ConflictException('Bu e-posta adresiyle zaten bir hesap var. Giriş yapmayı deneyin.');
    }

    const status: 'pending' | 'active' = cfg.registrationAutoApprove ? 'active' : 'pending';
    const passwordHash = await bcrypt.hash(dto.password, SALT_ROUNDS);

    let userId = '';
    let shopId = '';
    try {
      await this.dataSource.transaction(async (m) => {
        // Kurulum lisansının işletme sayısı (kilitli sayım: aynı anda iki kayıt sınırı aşamaz).
        await this.license.assertCanAddBusiness(m);
        const user = await m.save(
          m.create(User, {
            fullName: dto.ownerName,
            email,
            phone: dto.phone,
            role: UserRole.EMPLOYEE,
            isActive: true,
            passwordHash,
          }),
        );
        userId = user.id;
        const company = dto.ownerKind === 'company';
        const owner = await m.save(
          m.create(BusinessOwner, {
            kind: company ? 'company' : 'person',
            name: company ? dto.companyName! : dto.ownerName,
            contactPerson: company ? dto.ownerName : null,
            phone: dto.phone,
            email,
            userId,
            status: 'pending',
          }),
        );
        const shop = await m.save(
          m.create(Shop, {
            name: dto.businessName,
            isActive: true,
            status,
            plan: cfg.trialDays > 0 ? 'deneme' : 'standard',
            subscriptionUntil: cfg.trialDays > 0 ? todayPlus(cfg.trialDays) : null,
            ownerId: owner.id,
            legalName: dto.companyName || dto.businessName,
            contactPerson: dto.ownerName,
            phone: dto.businessPhone || dto.phone,
            email,
            website: dto.website ?? null,
            province,
            district,
            addressLine: dto.addressLine ?? null,
            description: dto.description ?? null,
            directoryVisible: true,
            // Ağa katılım: yeni işletme açık başlar (profilinden kapatabilir).
            shareDebtInfo: true,
            shareCustomerInfo: true,
          }),
        );
        shopId = shop.id;
        await m.save(m.create(ShopMember, { shopId, userId, isAdmin: true, permissions: fullPermissions() }));
        for (const labelId of new Set(dto.labelIds)) {
          await m.save(m.create(ShopLabel, { shopId, labelId }));
        }
      });
    } catch (err) {
      // Eşzamanlı aynı e-posta: benzersiz dizin ikinci kaydı reddeder.
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictException('Bu e-posta adresiyle zaten bir hesap var. Giriş yapmayı deneyin.');
      }
      throw err;
    }

    // İşletmenin boş sistemi: depo, tarifeler, örnek malzeme türleri. Başarısız olursa
    // yarım kalan hesap bırakılmaz.
    try {
      await ShopContext.forShop(shopId, () => seedShopDefaults(this.dataSource, { businessName: dto.businessName }));
    } catch (err) {
      this.logger.error(`İşletme varsayılanları kurulamadı (${dto.businessName}): ${(err as Error).message}`);
      await this.rollbackRegistration(shopId, userId);
      throw new InternalServerErrorException('Hesabınız oluşturulamadı. Lütfen biraz sonra tekrar deneyin.');
    }

    // Kabul kaydı (kullanıcı, sürüm, zaman, IP). Başarısız olsa da kayıt bozulmaz: kullanıcı girişte yeniden onaylar.
    await this.legal.accept(userId, dto.acceptedLegal ?? [], 'register').catch((err: Error) =>
      this.logger.warn(`Kayıt rızası yazılamadı: ${err.message}`),
    );

    const event: BusinessRegisteredEvent = {
      shopId,
      shopName: dto.businessName,
      ownerName: dto.ownerName,
      email,
      phone: dto.phone,
      province,
      district,
      status,
    };
    this.events.emit('business.registered', event);
    this.logger.log(`Yeni işletme kaydı: ${dto.businessName} (${province}/${district}) — ${status}`);

    // E-posta doğrulama bağlantısı (başarısızlık kaydı bozmaz); hesap çalışır, doğrulanmamış bant gösterilir.
    void this.identity.sendVerification(userId);

    const user = await this.dataSource.getRepository(User).findOneOrFail({ where: { id: userId } });
    if (status === 'active') {
      return {
        status,
        message: 'Kaydınız tamamlandı. Hoş geldiniz!',
        shop: { id: shopId, name: dto.businessName },
        auth: await this.auth.issueFor(user),
      };
    }
    return {
      status,
      message:
        'Kaydınız alındı. Yönetici onayladığında e-posta adresiniz ve parolanızla giriş yapabilirsiniz.',
      shop: { id: shopId, name: dto.businessName },
    };
  }

  /**
   * Sahibin yeni işletmesi (uygulama içinden). Sahip onaylı, işletmelerinden hiçbiri askıda ya da süresi dolmuş değil ve
   * paketin şube hakkı yetiyorsa hemen açılır ve paketi/bitişi ilk işletmesininkidir (yeni deneme süresi verilmez);
   * değilse sistem sahibinin onayını bekler.
   */
  async addBusiness(actor: ShopActor, dto: AddBusinessDto): Promise<RegistrationResult> {
    const province = this.geo.canonicalProvince(dto.province);
    if (!province) throw new BadRequestException('İl listeden seçilmelidir.');
    const district = this.geo.canonicalDistrict(province, dto.district);
    if (!district) throw new BadRequestException(`"${province}" iline ait bir ilçe seçin.`);
    await this.labels.assertUsable(dto.labelIds);
    const platform = ShopAccessService.isOwner(actor);

    const { shop, owner } = await this.dataSource.transaction(async (m) => {
      const owner = platform
        ? await this.owners.forUser(m, actor.id, 'approved')
        : await m.getRepository(BusinessOwner).findOne({ where: { userId: actor.id }, order: { createdAt: 'ASC' } });
      if (!owner) throw new ForbiddenException('Yeni işletmeyi yalnız işletme sahibi açabilir.');
      // Aynı anda iki istek hakkı aşmasın.
      await m.query(`SELECT id FROM business_owners WHERE id = $1 FOR UPDATE`, [owner.id]);
      const mine = await m.getRepository(Shop).find({ where: { ownerId: owner.id }, order: { createdAt: 'ASC' } });
      const roots = mine.filter((s) => !s.parentShopId);
      if (!platform && roots.some((s) => s.status === 'pending')) {
        throw new ConflictException('Onay bekleyen bir işletmeniz var. Onaylanınca yenisini ekleyebilirsiniz.');
      }
      const ref = roots.find((s) => s.status === 'active' && s.isActive) ?? null;
      const limit = ref ? (await this.limits.limitsOf({ plan: ref.plan, limits: ref.limits }, m)).branches : 0;
      const status = platform || opensDirectly(owner.status, mine, limit) ? 'active' : 'pending';
      await this.license.assertCanAddBusiness(m);
      const shop = await m.save(
        m.create(Shop, {
          name: dto.businessName,
          isActive: true,
          status,
          ownerId: owner.id,
          plan: ref?.plan ?? 'standard',
          subscriptionUntil: ref?.subscriptionUntil ?? null,
          features: { ...(ref?.features ?? {}) },
          ...(ref ? { catalogMode: ref.catalogMode } : {}),
          legalName: owner.kind === 'company' ? owner.name : dto.businessName,
          contactPerson: owner.contactPerson || owner.name,
          phone: dto.businessPhone || owner.phone || null,
          email: owner.email ?? null,
          province,
          district,
          addressLine: dto.addressLine ?? null,
          directoryVisible: true,
          shareDebtInfo: true,
          shareCustomerInfo: true,
        }),
      );
      if (!platform) await m.save(m.create(ShopMember, { shopId: shop.id, userId: actor.id, isAdmin: true, permissions: fullPermissions() }));
      for (const labelId of new Set(dto.labelIds)) await m.save(m.create(ShopLabel, { shopId: shop.id, labelId }));
      return { shop, owner };
    });
    try {
      await ShopContext.forShop(shop.id, () => seedShopDefaults(this.dataSource, { businessName: dto.businessName }));
    } catch (err) {
      this.logger.error(`İşletme varsayılanları kurulamadı (${dto.businessName}): ${(err as Error).message}`);
      await this.rollbackRegistration(shop.id);
      throw new InternalServerErrorException('İşletme açılamadı. Lütfen biraz sonra tekrar deneyin.');
    }
    const status = shop.status as 'pending' | 'active';
    if (!platform) {
      this.events.emit('business.registered', {
        shopId: shop.id, shopName: shop.name, ownerName: owner.name, email: owner.email ?? '', phone: shop.phone ?? '', province, district, status,
      } satisfies BusinessRegisteredEvent);
    }
    return {
      status,
      message: status === 'active' ? 'İşletmeniz açıldı.' : 'İşletmeniz kaydedildi. Yönetici onaylayınca listenizde açılır.',
      shop: { id: shop.id, name: shop.name },
    };
  }

  /** Yarım kalan işletmeyi (ve yeni kayıtta sahibini ve hesabını) geri alır. */
  private async rollbackRegistration(shopId: string, userId?: string): Promise<void> {
    try {
      await ShopContext.unscoped(() =>
        this.dataSource.transaction(async (m) => {
          for (const table of [
            'app_settings', 'processing_rates', 'material_categories', 'warehouses', 'expense_categories',
          ]) {
            await m.query(`DELETE FROM "${table}" WHERE shop_id = $1`, [shopId]);
          }
          await m.delete(ShopLabel, { shopId });
          await m.delete(ShopMember, { shopId });
          await m.query(`DELETE FROM shops WHERE id = $1`, [shopId]);
          if (!userId) return;
          await m.query(`DELETE FROM business_owners WHERE user_id = $1`, [userId]);
          await m.query(`DELETE FROM users WHERE id = $1`, [userId]);
        }),
      );
    } catch (err) {
      this.logger.error(`Yarım kalan kayıt temizlenemedi (shop ${shopId}): ${(err as Error).message}`);
    }
  }
}
