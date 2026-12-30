import { writeChanged } from '../../common/utils/update-columns.util';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { DataSource, In, Raw, Repository } from 'typeorm';
import { UserRole } from '../../common/enums/user-role.enum';
import { ShopContext } from '../../common/shop/shop-context';
import {
  excessPermissions,
  fullPermissions,
  isSubset,
  normalizePermissions,
  ShopPermissions,
} from '../../common/shop/shop-permissions';
import { seedShopDefaults } from '../../database/seed';
import { AuditRequest } from '../audit/audit-request';
import { SettingsService } from '../settings/settings.service';
import { User } from '../users/entities/user.entity';
import { normalizeEmail, releaseDeletedAccount, voidResetLinks } from '../users/users.service';
import {
  AddMemberDto,
  CreateShopDto,
  UpdateMemberAccountDto,
  UpdateMemberDto,
  UpdateShopDto,
} from './dto/shop.dto';
import { ShopMember } from './entities/shop-member.entity';
import { Shop } from './entities/shop.entity';
import { copyShopCatalog, copyShopSettings } from './shop-copy';
import { ShopAccessInfo, ShopAccessService, ShopActor } from './shop-access.service';
import { LimitsService } from '../licensing/limits.service';
import { LicenseService } from '../licensing/license.service';
import type { CreateBranchDto } from '../licensing/dto/licensing.dto';

/** Ekip ekranındaki bir üye satırı. */
export interface MemberView {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  phone: string | null;
  isActive: boolean;
  isAdmin: boolean;
  permissions: ShopPermissions;
  /** Telegram botunda bu kişiyi tanıyan kimlik (boş: bağlı değil). */
  telegramUserId: string | null;
  /** Kullanıcının üye olduğu başka dükkân sayısı (hesap düzenleme kuralı için). */
  otherShops: number;
  /** Oturumdaki kullanıcı bu üyeyi düzenleyebilir mi? */
  editable: boolean;
}

/** Formlarda seçilen personel (ödemeyi teslim alan vb.). */
export interface StaffView {
  id: string;
  fullName: string;
}

const SALT_ROUNDS = 10;

/** Ekip ekranında listelenen dükkân (bkz. ShopsService.manageable). */
export interface ManageableShop {
  id: string;
  name: string;
  isActive: boolean;
  status: Shop['status'];
  plan: string;
  subscriptionUntil: string | null;
  createdAt: Date;
  /** Şube ise ana dükkânı (alt işletme); boşsa işletmenin kendisi. */
  parentShopId: string | null;
  /** Yalnız sistem sahibine. */
  adminNote?: string | null;
}

/**
 * Dükkânlar ve ekipleri.
 *
 * Sistem sahibi (OWNER): dükkân açar/kapatır, her dükkânın ekibini ve
 * herkesin izinlerini düzenler.
 *
 * Dükkân yöneticisi: yalnız yöneticisi olduğu dükkânın ekibini düzenler ve
 * şu kurallarla sınırlıdır:
 *  - kendi üyeliğini değiştiremez (kendine yetki veremez),
 *  - kendinde olmayan bir izni kimseye veremez,
 *  - izinleri kendisininkini aşan birini (ör. daha yetkili bir yöneticiyi)
 *    düzenleyemez ya da çıkaramaz,
 *  - sistem sahibine dokunamaz.
 */
@Injectable()
export class ShopsService {
  constructor(
    @InjectRepository(Shop) private readonly shops: Repository<Shop>,
    @InjectRepository(ShopMember) private readonly members: Repository<ShopMember>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly access: ShopAccessService,
    private readonly settings: SettingsService,
    private readonly limits: LimitsService,
    private readonly license: LicenseService,
  ) {}

  // ── Dükkânlar ───────────────────────────────────────────────────────

  /**
   * Ekip ekranı: sistem sahibine hepsi, yöneticiye yönettikleri. Sistem sahibinin
   * işletme için tuttuğu gizli not (`adminNote`) ve özellik anahtarları yalnız
   * sistem sahibine döner; işletme yöneticisi kendi dükkânının adını, durumunu
   * ve ekibini görür.
   */
  async manageable(actor: ShopActor): Promise<(ManageableShop & { memberCount: number })[]> {
    const isOwner = ShopAccessService.isOwner(actor);
    const list = isOwner
      ? await this.shops.find({ order: { createdAt: 'ASC' } })
      : await this.adminShops(actor);
    const counts: { shop_id: string; n: string }[] = list.length
      ? await this.dataSource.query(
          `SELECT "shop_id", COUNT(*) AS n FROM "shop_members" WHERE "shop_id" = ANY($1) GROUP BY "shop_id"`,
          [list.map((s) => s.id)],
        )
      : [];
    const byShop = new Map(counts.map((c) => [c.shop_id, Number(c.n)]));
    return list.map((s) => ({
      ...this.manageView(s, isOwner),
      memberCount: byShop.get(s.id) ?? 0,
    }));
  }

  /** Ekip ekranındaki dükkân satırı: yalnız işletmenin kendi bilmesi gerekenler. */
  private manageView(s: Shop, isOwner: boolean): ManageableShop {
    return {
      id: s.id,
      name: s.name,
      isActive: s.isActive,
      status: s.status,
      plan: s.plan,
      subscriptionUntil: s.subscriptionUntil ?? null,
      createdAt: s.createdAt,
      parentShopId: s.parentShopId ?? null,
      ...(isOwner ? { adminNote: s.adminNote ?? null } : {}),
    };
  }

  /**
   * Sistem sahibi dükkân açar. `parentShopId` verilirse o işletmenin şubesi olur (sistem sahibi şube limitinden
   * muaftır); verilmezse yeni bir işletmedir ve kurulum lisansının işletme sayısına takılır.
   */
  async create(dto: CreateShopDto): Promise<Shop> {
    const name = dto.name.trim();
    let source: Shop | null = null;
    if (dto.copyFromShopId) {
      source = await this.shops.findOne({ where: { id: dto.copyFromShopId } });
      if (!source) throw new NotFoundException('Kopyalanacak dükkân bulunamadı.');
    }
    let parent: Shop | null = null;
    if (dto.parentShopId) {
      const root = await this.limits.rootOf(dto.parentShopId);
      parent = root ? await this.shops.findOne({ where: { id: root.id } }) : null;
      if (!parent) throw new NotFoundException('Ana işletme bulunamadı.');
    }
    const shop = await this.dataSource.transaction(async (m) => {
      if (parent) {
        await this.limits.lockRoot(m, parent.id);
        return m.getRepository(Shop).save(m.getRepository(Shop).create(this.branchOf(parent, name)));
      }
      await this.license.assertCanAddBusiness(m);
      return m.getRepository(Shop).save(m.getRepository(Shop).create({ name, isActive: true }));
    });
    await this.fillNewShop(shop, name, source, !!dto.copyCatalog, !!dto.copySettings);
    return shop;
  }

  /** Şube kaydı: kiralama durumu, paket, süre, özellikler ve katalog kipi ana dükkândan gelir. */
  private branchOf(parent: Shop, name: string): Partial<Shop> {
    return {
      name,
      isActive: true,
      parentShopId: parent.id,
      ownerId: parent.ownerId ?? null,
      status: parent.status,
      plan: parent.plan,
      subscriptionUntil: parent.subscriptionUntil ?? null,
      features: { ...(parent.features ?? {}) },
      catalogMode: parent.catalogMode,
      province: parent.province ?? null,
      district: parent.district ?? null,
      directoryVisible: false,
    };
  }

  /** Kopyalanan katalog/ayarlar ve kopyalanmayan her şey için varsayılanlar (depo, tarifeler, türler). */
  private async fillNewShop(shop: Shop, name: string, source: Shop | null, copyCatalog: boolean, copySettings: boolean) {
    if (source && copyCatalog) {
      await copyShopCatalog(this.dataSource, source.id, shop.id);
    }
    if (source && copySettings) {
      await copyShopSettings(this.dataSource, source.id, shop.id, name);
    }
    await ShopContext.forShop(shop.id, () => seedShopDefaults(this.dataSource, { businessName: name }));
  }

  /**
   * İşletme yöneticisi kendi işletmesine şube (alt işletme) açar: yalnız ana dükkânın yöneticisi, şube limiti
   * içinde. Aynı anda iki şube açılırken limit aşılmasın diye ana dükkân satırı kilitlenir. Açan kişi şubenin
   * yöneticisi olur (zaten işletmede sayıldığından çalışan hakkı harcamaz).
   */
  async createBranch(actor: ShopActor, shopId: string, dto: CreateBranchDto): Promise<ManageableShop> {
    const mine = await this.requireManager(actor, shopId);
    const root = await this.limits.rootOf(shopId);
    if (!root) throw new NotFoundException('Dükkân bulunamadı.');
    if (!mine.isOwner) {
      if (mine.expired) {
        throw new ForbiddenException('Kiralama süreniz dolmuş: yeni şube açılamaz. Lütfen yönetici ile iletişime geçin.');
      }
      const rootAccess = root.id === shopId ? mine : await this.access.resolve(actor, root.id);
      if (!rootAccess.isAdmin) throw new ForbiddenException('Şubeyi yalnız ana işletmenin yöneticisi açabilir.');
    }
    const parent = await this.shops.findOne({ where: { id: root.id } });
    if (!parent) throw new NotFoundException('Dükkân bulunamadı.');
    const name = dto.name.trim();
    const shop = await this.dataSource.transaction(async (m) => {
      await this.limits.lockRoot(m, parent.id);
      if (!mine.isOwner) await this.limits.assertBranchSlot(m, parent.id);
      const created = await m.getRepository(Shop).save(m.getRepository(Shop).create(this.branchOf(parent, name)));
      if (!mine.isOwner) {
        await m.getRepository(ShopMember).save(
          m.getRepository(ShopMember).create({ shopId: created.id, userId: actor.id, isAdmin: true, permissions: fullPermissions() }),
        );
      }
      return created;
    });
    await this.fillNewShop(shop, name, parent, !!dto.copyCatalog, !!dto.copySettings);
    return this.manageView(shop, mine.isOwner);
  }

  async update(id: string, dto: UpdateShopDto): Promise<Shop> {
    const shop = await this.shops.findOne({ where: { id } });
    if (!shop) throw new NotFoundException('Dükkân bulunamadı.');
    const before = { ...shop };
    if (dto.name !== undefined) shop.name = dto.name.trim();
    if (dto.isActive !== undefined) {
      if (!dto.isActive) {
        const open = await this.shops.count({ where: { isActive: true } });
        if (shop.isActive && open <= 1) {
          throw new BadRequestException('Son açık dükkân kapatılamaz.');
        }
      }
      shop.isActive = dto.isActive;
    }
    await writeChanged(this.shops, before, shop);
    return shop;
  }

  // ── Ekip ────────────────────────────────────────────────────────────

  async listMembers(actor: ShopActor, shopId: string): Promise<MemberView[]> {
    const mine = await this.requireManager(actor, shopId);
    const rows = await this.members.find({
      where: { shopId },
      relations: { user: true },
    });
    const live = rows.filter((m) => m.user && !m.user.deletedAt);
    const others = await this.otherShopCounts(live.map((m) => m.userId), shopId);
    return live
      .map((m) => this.view(m, others.get(m.userId) ?? 0, this.canEdit(actor, mine, m)))
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'tr'));
  }

  async addMember(actor: ShopActor, shopId: string, dto: AddMemberDto): Promise<MemberView> {
    const mine = await this.requireManager(actor, shopId);
    const permissions = normalizePermissions(dto.permissions ?? {});
    this.assertCanGrant(mine, permissions);

    let user: User | null = null;
    let newUser: Partial<User> | null = null;
    if (dto.newUser) {
      const email = normalizeEmail(dto.newUser.email);
      if (await this.userByEmail(email)) {
        throw new ConflictException('Bu e-posta zaten kayıtlı; "Var olan kullanıcı" ile e-postasını yazarak ekleyin.');
      }
      newUser = {
        fullName: dto.newUser.fullName.trim(),
        email,
        phone: dto.newUser.phone?.trim() || undefined,
        role: UserRole.EMPLOYEE,
        isActive: true,
        passwordHash: await bcrypt.hash(dto.newUser.password, SALT_ROUNDS),
      };
    } else if (dto.userId) {
      // Kullanıcı listesini yalnız sistem sahibi görür; yönetici e-postayla ekler.
      if (!mine.isOwner) throw new ForbiddenException('Kullanıcıyı e-postasıyla ekleyin.');
      user = await this.users.findOne({ where: { id: dto.userId } });
    } else if (dto.email) {
      user = await this.userByEmail(dto.email);
      // İşletme yöneticisi yalnız ZATEN kendi yönettiği bir dükkânın üyesini (çok şubeli
      // işletme) bu dükkâna ekleyebilir. Başka işletmenin çalışanı ya da kayıtlı herhangi bir
      // e-posta bulunamamış gibi yanıtlanır: e-posta taraması ve başkasının ekibine
      // girmek mümkün olmasın. Bu işletmenin ekibinden çıkarılmış ve başka yerde çalışmayan
      // kişi geri alınabilir (yanlışlıkla çıkarılan çalışan dışarıda kalmasın).
      if (
        user &&
        !mine.isOwner &&
        !(await this.sharesManagedShop(actor, user.id)) &&
        !(await this.formerMember(actor, user))
      ) {
        user = null;
      }
    } else {
      throw new BadRequestException('Eklenecek kullanıcıyı seçin ya da yeni hesap bilgilerini girin.');
    }
    if (!newUser && !user) throw new NotFoundException('Kullanıcı bulunamadı.');
    // Müşteri hesabı hiçbir dükkânın ekibine giremez; bulunamamış gibi yanıtlanır (hesap taraması olmasın).
    if (user?.kind === 'customer') throw new NotFoundException('Kullanıcı bulunamadı.');
    if (user?.role === UserRole.OWNER) {
      throw new BadRequestException('Sistem sahibi her dükkâna zaten erişir.');
    }
    if (user && (await this.members.findOne({ where: { shopId, userId: user.id } }))) {
      throw new ConflictException('Bu kullanıcı zaten bu dükkânın üyesi.');
    }
    // Çalışan limiti (sistem sahibi muaf): ana dükkân satırı kilitlenir, sayım ve ekleme aynı işlemde yapılır;
    // aynı anda gelen iki ekleme sırayla işlenir, ikincisi güncel sayıyı görür ve limit aşılmaz.
    const member = await this.dataSource.transaction(async (m) => {
      if (!mine.isOwner) {
        const root = await this.limits.rootOf(shopId, m);
        if (root) {
          await this.limits.lockRoot(m, root.id);
          await this.limits.assertEmployeeSlot(m, root.id, {
            userId: user?.id ?? null,
            becomesHolder: root.id === shopId && !!dto.isAdmin,
          });
        }
      }
      if (newUser) await releaseDeletedAccount(m, newUser.email!);
      if (newUser) user = await m.getRepository(User).save(m.getRepository(User).create(newUser));
      const repo = m.getRepository(ShopMember);
      if (await repo.findOne({ where: { shopId, userId: user!.id } })) {
        throw new ConflictException('Bu kullanıcı zaten bu dükkânın üyesi.');
      }
      return repo.save(repo.create({ shopId, userId: user!.id, isAdmin: !!dto.isAdmin, permissions }));
    });
    if (!user) throw new NotFoundException('Kullanıcı bulunamadı.');
    AuditRequest.describe(user.fullName);
    member.user = user;
    const others = await this.otherShopCounts([user.id], shopId);
    return this.view(member, others.get(user.id) ?? 0, true);
  }

  async updateMember(
    actor: ShopActor,
    shopId: string,
    memberId: string,
    dto: UpdateMemberDto,
  ): Promise<MemberView> {
    const mine = await this.requireManager(actor, shopId);
    const member = await this.memberIn(shopId, memberId);
    this.assertCanEdit(actor, mine, member);
    AuditRequest.describe(member.user?.fullName);
    if (dto.permissions !== undefined) {
      const permissions = normalizePermissions(dto.permissions);
      this.assertCanGrant(mine, permissions);
      member.permissions = permissions;
    }
    if (dto.isAdmin !== undefined) member.isAdmin = dto.isAdmin;
    const saved = await this.members.save(member);
    const others = await this.otherShopCounts([member.userId], shopId);
    return this.view(saved, others.get(member.userId) ?? 0, true);
  }

  async removeMember(actor: ShopActor, shopId: string, memberId: string): Promise<void> {
    const mine = await this.requireManager(actor, shopId);
    const member = await this.memberIn(shopId, memberId);
    this.assertCanEdit(actor, mine, member);
    AuditRequest.describe(member.user?.fullName);
    await this.members.delete({ id: member.id });
    // Kişinin satırı da değişmiş sayılır: yerel sunucu parola özetini siler (docs/SYNC.md).
    await this.members.manager.update(User, { id: member.userId }, { updatedAt: ShopContext.now() });
  }

  /**
   * Üyenin hesabı (ad, telefon, parola, etkin). Yönetici ancak kullanıcının
   * üye olduğu HER dükkânın yöneticisiyse düzenleyebilir — başka dükkândaki
   * bir hesabın parolasını değiştiremesin.
   */
  async updateMemberAccount(
    actor: ShopActor,
    shopId: string,
    memberId: string,
    dto: UpdateMemberAccountDto,
  ): Promise<MemberView> {
    const mine = await this.requireManager(actor, shopId);
    const member = await this.memberIn(shopId, memberId);
    this.assertCanEdit(actor, mine, member);
    AuditRequest.describe(member.user?.fullName);
    if (!mine.isOwner) {
      const theirShops = await this.members.find({ where: { userId: member.userId } });
      const managed = new Set((await this.adminShops(actor)).map((s) => s.id));
      if (theirShops.some((m) => !managed.has(m.shopId))) {
        throw new ForbiddenException(
          'Bu kişi yönetmediğiniz bir dükkânda da çalışıyor; hesabını sistem sahibi düzenleyebilir.',
        );
      }
    }
    const user = await this.users.findOne({ where: { id: member.userId } });
    if (!user) throw new NotFoundException('Kullanıcı bulunamadı.');
    const before = { ...user };
    if (dto.fullName !== undefined) user.fullName = dto.fullName.trim();
    if (dto.phone !== undefined) user.phone = dto.phone.trim() || null;
    // Pasif hesabı yeniden açmak çalışan hakkı harcar (pasif hesap sayılmaz); sistem sahibi muaf.
    const reactivating = dto.isActive === true && !user.isActive && !mine.isOwner;
    if (dto.isActive !== undefined) user.isActive = dto.isActive;
    if (dto.password) {
      user.passwordHash = await bcrypt.hash(dto.password, SALT_ROUNDS);
      // Yönetici parolayı değiştirince (ör. çalınan hesap) kişinin açık oturumları da düşer.
      user.passwordChangedAt = new Date();
      await voidResetLinks(this.dataSource, user.id);
    }
    if (dto.telegramUserId !== undefined) {
      const tg = dto.telegramUserId.trim() || null;
      // Sistem sahibinin güvendiği (botta tam yetkili) Telegram kimliği, bir işletme yöneticisi
      // tarafından bir hesaba bağlanamaz: bot önce hesaba bağlı kimliğe baktığından, kimliği
      // bilen biri sistem sahibinin bottaki erişimini kısıtlı bir işletme hesabına çekebilirdi.
      if (tg && !mine.isOwner && (await this.settings.isUserAllowed(tg))) {
        throw new ConflictException('Bu Telegram kimliği başka bir hesaba bağlı.');
      }
      if (tg) {
        const taken = await this.users.findOne({ where: { telegramUserId: tg } });
        if (taken && taken.id !== user.id) {
          // Hesabın kime ait olduğu söylenmez (başka işletmenin çalışanı olabilir).
          throw new ConflictException('Bu Telegram kimliği başka bir hesaba bağlı.');
        }
      }
      user.telegramUserId = tg;
    }
    if (reactivating) {
      await this.dataSource.transaction(async (m) => {
        const root = await this.limits.rootOf(shopId, m);
        if (root) {
          await this.limits.lockRoot(m, root.id);
          await this.limits.assertEmployeeSlot(m, root.id, { userId: user.id });
        }
        await writeChanged(m.getRepository(User), before, user);
      });
    } else {
      await writeChanged(this.users, before, user);
    }
    member.user = user;
    const others = await this.otherShopCounts([user.id], shopId);
    return this.view(member, others.get(user.id) ?? 0, true);
  }

  /**
   * Bu dükkânda çalışanlar (formlardaki personel seçimi). Sistem sahipleri
   * listeye yalnız isteği yapan da sistem sahibiyse girer: işletmenin çalışanı
   * platform yöneticisinin kim olduğunu görmez.
   */
  async staff(shopId: string, includeOwners = false): Promise<StaffView[]> {
    const rows = await this.members.find({ where: { shopId }, relations: { user: true } });
    const owners = includeOwners
      ? await this.users.find({ where: { role: UserRole.OWNER, isActive: true } })
      : [];
    const seen = new Set<string>();
    const out: StaffView[] = [];
    for (const u of [...rows.map((m) => m.user), ...owners]) {
      if (!u || !u.isActive || u.deletedAt || seen.has(u.id)) continue;
      seen.add(u.id);
      out.push({ id: u.id, fullName: u.fullName });
    }
    return out.sort((a, b) => a.fullName.localeCompare(b.fullName, 'tr'));
  }

  // ── Kurallar ────────────────────────────────────────────────────────

  /** Sistem sahibi ya da o dükkânın yöneticisi olmalı. */
  private async requireManager(actor: ShopActor, shopId: string): Promise<ShopAccessInfo> {
    const mine = await this.access.resolve(actor, shopId);
    if (!mine.isOwner && !mine.isAdmin) {
      throw new ForbiddenException('Bu dükkânın ekibini yalnız yöneticisi düzenleyebilir.');
    }
    return mine;
  }

  private canEdit(actor: ShopActor, mine: ShopAccessInfo, target: ShopMember): boolean {
    if (mine.isOwner) return true;
    if (target.userId === actor.id) return false;
    return isSubset(normalizePermissions(target.permissions), mine.permissions);
  }

  private assertCanEdit(actor: ShopActor, mine: ShopAccessInfo, target: ShopMember): void {
    if (mine.isOwner) return;
    if (target.userId === actor.id) {
      throw new ForbiddenException('Kendi üyeliğinizi değiştiremezsiniz.');
    }
    if (!isSubset(normalizePermissions(target.permissions), mine.permissions)) {
      throw new ForbiddenException('Bu kişinin izinleri sizinkini aşıyor; düzenleyemezsiniz.');
    }
  }

  private assertCanGrant(mine: ShopAccessInfo, permissions: ShopPermissions): void {
    if (mine.isOwner) return;
    const excess = excessPermissions(permissions, mine.permissions);
    if (excess.length) {
      throw new ForbiddenException(`Kendinizde olmayan izinleri veremezsiniz: ${excess.join(', ')}.`);
    }
  }

  private async memberIn(shopId: string, memberId: string): Promise<ShopMember> {
    const member = await this.members.findOne({
      where: { id: memberId, shopId },
      relations: { user: true },
    });
    if (!member) throw new NotFoundException('Üye bulunamadı.');
    return member;
  }

  /** `userId`, `actor`ın yönettiği dükkânlardan en az birinin üyesi mi? */
  private async sharesManagedShop(actor: ShopActor, userId: string): Promise<boolean> {
    const managed = (await this.adminShops(actor)).map((s) => s.id);
    if (!managed.length) return false;
    const rows = await this.members.find({ where: { userId } });
    return rows.some((m) => managed.includes(m.shopId));
  }

  /** Etkin hesap, e-posta büyük/küçük harfe bakılmadan. */
  private userByEmail(email: string): Promise<User | null> {
    return this.users.findOne({ where: { email: Raw((a) => `lower(${a}) = :email`, { email: normalizeEmail(email) }) } });
  }

  /**
   * Hiçbir ekipte olmayan bu kişi, daha önce `actor`ın yönettiği bir dükkânda mıydı? Üyelik silinince iz
   * kalmadığından denetim kaydına bakılır: hesabı o dükkân açmış ya da kişi o dükkânda işlem yapmış.
   */
  private async formerMember(actor: ShopActor, user: User): Promise<boolean> {
    if ((await this.members.find({ where: { userId: user.id } })).length) return false;
    const managed = (await this.adminShops(actor)).map((s) => s.id);
    if (!managed.length) return false;
    const rows: unknown[] = await this.dataSource.query(
      `SELECT 1 FROM audit_logs
        WHERE (user_id = $1 AND status < 300 AND shop_id = ANY($2::uuid[]))
           OR (entity = 'shops' AND action = 'members' AND status < 300 AND entity_id = ANY($2::text[])
               AND lower(changes -> 'newUser' ->> 'email') = $3)
       UNION ALL
       SELECT 1 FROM audit_archives WHERE shop_id = ANY($2::uuid[]) AND worker_ids @> ARRAY[$1::uuid]
        LIMIT 1`,
      [user.id, managed, normalizeEmail(user.email)],
    );
    return rows.length > 0;
  }

  private async adminShops(actor: ShopActor): Promise<Shop[]> {
    const rows = await this.members.find({
      where: { userId: actor.id, isAdmin: true },
      relations: { shop: true },
    });
    return rows
      .map((m) => m.shop!)
      .filter((s) => s && s.isActive && !s.deletedAt)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  private async otherShopCounts(userIds: string[], shopId: string): Promise<Map<string, number>> {
    if (!userIds.length) return new Map();
    const rows = await this.members.find({ where: { userId: In(userIds) } });
    const out = new Map<string, number>();
    for (const r of rows) {
      if (r.shopId !== shopId) out.set(r.userId, (out.get(r.userId) ?? 0) + 1);
    }
    return out;
  }

  private view(m: ShopMember, otherShops: number, editable: boolean): MemberView {
    return {
      id: m.id,
      userId: m.userId,
      fullName: m.user?.fullName ?? '',
      email: m.user?.email ?? '',
      phone: m.user?.phone ?? null,
      isActive: m.user?.isActive ?? false,
      isAdmin: m.isAdmin,
      permissions: normalizePermissions(m.permissions),
      telegramUserId: m.user?.telegramUserId ?? null,
      otherShops,
      editable,
    };
  }
}
