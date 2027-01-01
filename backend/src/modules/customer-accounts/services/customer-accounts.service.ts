import { writeChanged } from '../../../common/utils/update-columns.util';
import { LegalService } from '../../legal/legal.service';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectDataSource } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { DataSource } from 'typeorm';
import { buildPaginatedResult, PaginatedResult } from '../../../common/dto/paginated-result';
import { UserRole } from '../../../common/enums/user-role.enum';
import { normalizePhone } from '../../../common/utils/phone.util';
import { escapeLike, foldTr, sqlFold } from '../../../common/utils/search.util';
import { AuthResult, AuthService } from '../../auth/auth.service';
import { IdentityService } from '../../identity/identity.service';
import { GeoService } from '../../geo/geo.service';
import { PlatformSettingsService } from '../../platform/platform-settings.service';
import { User } from '../../users/entities/user.entity';
import {
  CONSENT_VERSION,
  QueryCustomerAccountsDto,
  RegisterCustomerDto,
  UpdateCustomerAccountAdminDto,
  UpdateCustomerProfileDto,
} from '../dto/customer-account.dto';
import { CustomerAccount, CustomerAccountStatus } from '../entities/customer-account.entity';

const SALT_ROUNDS = 10;

export interface CustomerRegistrationResult {
  status: 'pending' | 'active';
  message: string;
  /** Yalnız active iken: kayıt biter bitmez oturum açılır. */
  auth?: AuthResult;
}

/** Müşterinin kendi profil görünümü (vergi/TC no maskelenmeden yalnız kendisine). */
export interface CustomerProfileView {
  id: string;
  email: string;
  accountType: 'individual' | 'corporate';
  fullName: string;
  companyName: string | null;
  taxId: string | null;
  taxOffice: string | null;
  phone: string;
  phoneVerified: boolean;
  province: string;
  district: string;
  addressLine: string | null;
  notifyEmail: boolean;
  notifyWhatsapp: boolean;
  status: CustomerAccountStatus;
  createdAt: Date;
}

/** Sistem sahibinin listesi: vergi/TC no YOK (gerekmez), parola özeti yok. */
export interface CustomerAccountAdminView {
  id: string;
  userId: string;
  email: string;
  accountType: 'individual' | 'corporate';
  fullName: string;
  companyName: string | null;
  phone: string;
  province: string;
  district: string;
  status: CustomerAccountStatus;
  adminNote: string | null;
  createdAt: Date;
  requestCount: number;
  activeLinkCount: number;
}

/**
 * Müşteri hesabı (sektör dışı son kullanıcı): kayıt, profil, durum ve sistem sahibinin yönetimi.
 * Hesap bir `users` satırı (kind = 'customer', rol: employee — rol hiçbir yetki vermez, tür belirleyicidir)
 * ve bir `customer_accounts` satırıdır. Dükkân açılmaz.
 */
@Injectable()
export class CustomerAccountsService {
  private readonly logger = new Logger(CustomerAccountsService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly settings: PlatformSettingsService,
    private readonly geo: GeoService,
    private readonly auth: AuthService,
    private readonly events: EventEmitter2,
    private readonly identity: IdentityService,
    private readonly legal: LegalService,
  ) {}

  private get repo() {
    return this.dataSource.getRepository(CustomerAccount);
  }

  // ── Kayıt ──────────────────────────────────────────────────────────

  async register(dto: RegisterCustomerDto): Promise<CustomerRegistrationResult> {
    const cfg = await this.settings.get();
    if (cfg.customerRegistration === 'closed') {
      throw new ForbiddenException('Müşteri kaydı şu an kapalı. Lütfen daha sonra tekrar deneyin.');
    }
    const { province, district } = this.location(dto.province, dto.district);
    this.assertCorporate(dto.accountType, dto.companyName);
    // Yayımlanmış zorunlu müşteri metinleri (koşullar + aydınlatma) kabul edilmeli.
    await this.legal.assertRegistrationAccepted(dto.acceptedLegal, 'customer');

    const email = dto.email.trim().toLowerCase();
    const taken: unknown[] = await this.dataSource.query(`SELECT 1 FROM users WHERE lower(email) = $1 LIMIT 1`, [email]);
    if (taken.length) {
      throw new ConflictException('Bu e-posta adresiyle zaten bir hesap var. Giriş yapmayı deneyin.');
    }

    const status: CustomerAccountStatus = cfg.customerRegistration === 'approval' ? 'pending' : 'active';
    const passwordHash = await bcrypt.hash(dto.password, SALT_ROUNDS);
    const now = new Date();
    let userId = '';
    try {
      await this.dataSource.transaction(async (m) => {
        const user = await m.save(
          m.create(User, {
            fullName: dto.fullName,
            email,
            phone: dto.phone,
            role: UserRole.EMPLOYEE,
            kind: 'customer',
            isActive: true,
            passwordHash,
          }),
        );
        userId = user.id;
        await m.save(
          m.create(CustomerAccount, {
            userId,
            accountType: dto.accountType,
            fullName: dto.fullName,
            companyName: dto.accountType === 'corporate' ? dto.companyName ?? null : null,
            taxId: dto.taxId ?? null,
            taxOffice: dto.taxOffice ?? null,
            phone: dto.phone,
            province,
            district,
            addressLine: dto.addressLine ?? null,
            kvkkNoticeAt: now,
            consentVersion: CONSENT_VERSION,
            status,
            statusChangedAt: now,
          }),
        );
      });
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictException('Bu e-posta adresiyle zaten bir hesap var. Giriş yapmayı deneyin.');
      }
      throw err;
    }

    this.events.emit('customer-account.registered', {
      fullName: dto.fullName,
      companyName: dto.companyName ?? null,
      province,
      district,
      status,
    });
    this.logger.log(`Yeni müşteri hesabı (${province}/${district}) — ${status}`);

    // Kabul kaydı (kullanıcı, sürüm, zaman, IP). Başarısız olsa da kayıt bozulmaz: kullanıcı girişte yeniden onaylar.
    await this.legal.accept(userId, dto.acceptedLegal ?? [], 'register').catch((err: Error) =>
      this.logger.warn(`Müşteri kayıt onayı yazılamadı: ${err.message}`),
    );

    // E-posta doğrulama bağlantısı (başarısızlık kaydı bozmaz); hesap çalışır, doğrulanmamış bant gösterilir.
    void this.identity.sendVerification(userId);

    if (status === 'active') {
      const user = await this.dataSource.getRepository(User).findOneOrFail({ where: { id: userId } });
      return { status, message: 'Hesabınız açıldı. Hoş geldiniz!', auth: await this.auth.issueFor(user) };
    }
    return {
      status,
      message: 'Kaydınız alındı. Hesabınız onaylandığında e-posta adresiniz ve parolanızla giriş yapabilirsiniz.',
    };
  }

  // ── Oturumdaki müşteri ─────────────────────────────────────────────

  /** Oturumdaki kullanıcının müşteri hesabı (durumundan bağımsız). */
  async forUser(userId: string): Promise<CustomerAccount> {
    const acc = await this.repo.findOne({ where: { userId } });
    if (!acc) throw new ForbiddenException('Müşteri hesabı bulunamadı.');
    return acc;
  }

  /**
   * Etkin müşteri hesabı: onay bekleyen ya da askıya alınan hesap panelde hiçbir işlem yapamaz
   * (yalnız durumunu görür). Her müşteri ucunun ilk adımıdır.
   */
  async requireActive(userId: string): Promise<CustomerAccount> {
    const acc = await this.forUser(userId);
    if (acc.status === 'pending') {
      throw new ForbiddenException('Hesabınız onay bekliyor. Onaylandığında kullanabilirsiniz.');
    }
    if (acc.status === 'suspended') {
      throw new ForbiddenException('Hesabınız askıya alınmış. Lütfen sistem yöneticisiyle iletişime geçin.');
    }
    return acc;
  }

  async profile(userId: string): Promise<CustomerProfileView> {
    const acc = await this.repo.findOne({
      where: { userId },
      select: { ...this.allColumns(), taxId: true },
    });
    if (!acc) throw new ForbiddenException('Müşteri hesabı bulunamadı.');
    const user = await this.dataSource.getRepository(User).findOneOrFail({ where: { id: userId } });
    return this.profileView(acc, user.email);
  }

  async updateProfile(userId: string, dto: UpdateCustomerProfileDto): Promise<CustomerProfileView> {
    const acc = await this.requireActive(userId);
    const next = { ...acc, ...this.definedOnly(dto) } as CustomerAccount;
    const loc = this.location(next.province, next.district);
    this.assertCorporate(next.accountType, next.companyName);
    const phoneChanged = dto.phone !== undefined && normalizePhone(dto.phone) !== normalizePhone(acc.phone);
    await this.repo.save(
      Object.assign(acc, this.definedOnly(dto), {
        province: loc.province,
        district: loc.district,
        companyName: next.accountType === 'corporate' ? next.companyName ?? null : null,
        // Telefon değişince doğrulama düşer.
        phoneVerifiedAt: phoneChanged ? null : acc.phoneVerifiedAt,
      }),
    );
    // Kullanıcı kaydındaki ad/telefon da güncel kalsın (oturum bilgisi).
    await this.dataSource.getRepository(User).update(userId, {
      fullName: acc.fullName,
      phone: acc.phone,
    });
    return this.profile(userId);
  }

  // ── Sistem sahibi ──────────────────────────────────────────────────

  async adminList(q: QueryCustomerAccountsDto): Promise<PaginatedResult<CustomerAccountAdminView>> {
    const params: unknown[] = [];
    const add = (v: unknown) => (params.push(v), `$${params.length}`);
    const where = ['a.deleted_at IS NULL'];
    if (q.status) where.push(`a.status = ${add(q.status)}`);
    const text = q.search?.trim();
    if (text) {
      const p = add(`%${escapeLike(foldTr(text))}%`);
      where.push(
        `(${sqlFold('a.full_name')} LIKE ${p} OR ${sqlFold("COALESCE(a.company_name, '')")} LIKE ${p}
          OR lower(u.email) LIKE ${p} OR a.phone_normalized LIKE ${add(`%${text.replace(/\D/g, '') || '§'}%`)})`,
      );
    }
    const whereSql = where.join(' AND ');
    const [{ n }] = await this.dataSource.query(
      `SELECT COUNT(*)::int AS n FROM customer_accounts a JOIN users u ON u.id = a.user_id WHERE ${whereSql}`,
      params,
    );
    const limit = q.limit ?? 20;
    const page = q.page ?? 1;
    const rows: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT a.id, a.user_id, u.email, a.account_type, a.full_name, a.company_name, a.phone, a.province, a.district,
              a.status, a.admin_note, a.created_at,
              (SELECT COUNT(*)::int FROM quote_requests r WHERE r.account_id = a.id AND r.deleted_at IS NULL) AS request_count,
              (SELECT COUNT(*)::int FROM customer_account_links l
                 WHERE l.account_id = a.id AND l.status = 'active' AND l.deleted_at IS NULL) AS link_count
         FROM customer_accounts a JOIN users u ON u.id = a.user_id
        WHERE ${whereSql}
        ORDER BY (a.status = 'pending') DESC, a.created_at DESC
        LIMIT ${add(limit)} OFFSET ${add((page - 1) * limit)}`,
      params,
    );
    return buildPaginatedResult(
      rows.map((r) => ({
        id: r.id as string,
        userId: r.user_id as string,
        email: r.email as string,
        accountType: r.account_type as 'individual' | 'corporate',
        fullName: r.full_name as string,
        companyName: (r.company_name as string) ?? null,
        phone: r.phone as string,
        province: r.province as string,
        district: r.district as string,
        status: r.status as CustomerAccountStatus,
        adminNote: (r.admin_note as string) ?? null,
        createdAt: r.created_at as Date,
        requestCount: r.request_count as number,
        activeLinkCount: r.link_count as number,
      })),
      n,
      page,
      limit,
    );
  }

  async adminStats(): Promise<{ total: number; active: number; pending: number; suspended: number }> {
    const rows: { status: string; n: number }[] = await this.dataSource.query(
      `SELECT status, COUNT(*)::int AS n FROM customer_accounts WHERE deleted_at IS NULL GROUP BY status`,
    );
    const by = (s: string) => rows.find((r) => r.status === s)?.n ?? 0;
    return { total: rows.reduce((t, r) => t + r.n, 0), active: by('active'), pending: by('pending'), suspended: by('suspended') };
  }

  async adminUpdate(id: string, dto: UpdateCustomerAccountAdminDto): Promise<{ id: string; status: CustomerAccountStatus }> {
    const acc = await this.repo.findOne({ where: { id } });
    if (!acc) throw new NotFoundException('Müşteri hesabı bulunamadı.');
    const before = { ...acc };
    if (dto.adminNote !== undefined) acc.adminNote = dto.adminNote;
    if (dto.status && dto.status !== acc.status) {
      acc.status = dto.status;
      acc.statusChangedAt = new Date();
    }
    await writeChanged(this.repo, before, acc);
    return { id: acc.id, status: acc.status };
  }

  // ── yardımcılar ────────────────────────────────────────────────────

  private location(provinceIn: string, districtIn: string): { province: string; district: string } {
    const province = this.geo.canonicalProvince(provinceIn);
    if (!province) throw new BadRequestException('İl listeden seçilmelidir.');
    const district = this.geo.canonicalDistrict(province, districtIn);
    if (!district) throw new BadRequestException(`"${province}" iline ait bir ilçe seçin.`);
    return { province, district };
  }

  private assertCorporate(type: string, companyName: string | null | undefined): void {
    if (type === 'corporate' && !(companyName && companyName.trim().length >= 2)) {
      throw new BadRequestException('Kurumsal hesapta firma unvanı gerekir.');
    }
  }

  private definedOnly<T extends object>(dto: T): Partial<T> {
    return Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined)) as Partial<T>;
  }

  /** select: false sütunu (tax_id) eklenirken diğerleri de seçilsin. */
  private allColumns(): Record<string, true> {
    return Object.fromEntries(
      this.repo.metadata.columns.map((c) => [c.propertyName, true] as const),
    ) as Record<string, true>;
  }

  private profileView(acc: CustomerAccount, email: string): CustomerProfileView {
    return {
      id: acc.id,
      email,
      accountType: acc.accountType,
      fullName: acc.fullName,
      companyName: acc.companyName ?? null,
      taxId: acc.taxId ?? null,
      taxOffice: acc.taxOffice ?? null,
      phone: acc.phone,
      phoneVerified: !!acc.phoneVerifiedAt,
      province: acc.province,
      district: acc.district,
      addressLine: acc.addressLine ?? null,
      notifyEmail: acc.notifyEmail !== false,
      notifyWhatsapp: acc.notifyWhatsapp !== false,
      status: acc.status,
      createdAt: acc.createdAt,
    };
  }
}
