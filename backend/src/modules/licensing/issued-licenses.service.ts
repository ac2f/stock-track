import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomBytes } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { LIMIT_KEYS, Limits, LimitKey, mergeOverride, resolveLimits } from '../../common/licensing/limits';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { mergeFeatures, resolveFeatures, SHOP_FEATURES } from '../../common/shop/shop-features';
import { AuditService } from '../audit/audit.service';
import { BusinessLicensePayload, signBusinessLicense } from './business-license-codec';
import {
  CreateInstallationLicenseDto,
  CreateIssuedLicenseDto,
  ListIssuedLicensesDto,
  RevokeIssuedLicenseDto,
  ReviseIssuedLicenseDto,
} from './dto/issued-license.dto';
import { IssuedLicense, IssuedLicenseKind, IssuedLicenseStatus } from './entities/issued-license.entity';
import { LicensePayload, signLicense } from './license-codec';
import { LicenseSigner, SigningNotConfiguredError } from './license-signer.service';
import { LicenseService } from './license.service';
import { syncBranches } from './branch-sync';
import { AccountLimits, LimitsService } from './limits.service';

const DAY = 86_400_000;

export interface IssuedLicenseView {
  id: string;
  kind: IssuedLicenseKind;
  licenseCode: string;
  version: number;
  previousId: string | null;
  status: IssuedLicenseStatus;
  shopId: string | null;
  shopName: string | null;
  licensee: string;
  planKey: string | null;
  limits: Record<string, number | null> | null;
  features: string[] | null;
  maxBusinesses: number | null;
  expiresAt: string | null;
  /** Bitişe kalan gün (negatif: geçmiş); süresizse null. */
  daysLeft: number | null;
  expired: boolean;
  note: string | null;
  issuedById: string | null;
  issuedByName: string | null;
  issuedAt: string;
  revokedAt: string | null;
  revokeReason: string | null;
  /** İmzalı anahtar yalnız ayrıntıda (liste hafif kalsın). */
  key?: string;
}

export interface ExpiringBusiness {
  shopId: string;
  name: string;
  plan: string;
  subscriptionUntil: string;
  daysLeft: number;
  limits: Limits;
  usage: AccountLimits['usage'];
  over: LimitKey[];
  /** Etkin işletme lisansı (yoksa null: tek tıkla oluşturulabilir). */
  license: { id: string; licenseCode: string; version: number; expiresAt: string | null } | null;
}

const todayStr = (): string => new Date().toISOString().slice(0, 10);
const addDays = (date: string, n: number): string => new Date(Date.parse(date) + n * DAY).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

function validDate(s: string): boolean {
  const t = Date.parse(s);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}

/**
 * Panelden lisans yönetimi (yalnız sistem sahibi; controller @Roles(OWNER) @NoShop @PrimaryOnly): işletme lisansı
 * oluştur / düzenle (yeni sürüm) / iptal et / listele, kurulum lisansı üret. Her işlem denetim kaydına yazılır
 * (KİMLİK ve özet; anahtar metni ASLA).
 *
 * İşletme lisansı oluşturulunca/düzenlenince işletmenin limitleri (shops.limits: 6 limit), abonelik bitişi
 * (subscription_until), paketi ve özellikleri LİSANSIN değerlerine eşitlenir — aynı işlemde, işletme satırı kilitliyken.
 */
@Injectable()
export class IssuedLicensesService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly signer: LicenseSigner,
    private readonly license: LicenseService,
    private readonly limits: LimitsService,
    private readonly audit: AuditService,
  ) {}

  // ── İmzalama durumu ──

  signerStatus() {
    const pub = this.signer.publicKey();
    return {
      configured: this.signer.configured,
      reason: this.signer.reason,
      /** Açık anahtar paylaşılabilir (özel anahtar asla verilmez). */
      publicKeyPem: this.signer.publicKeyPem(),
      /** Bu sunucu, bu anahtarla imzalanan KURULUM lisansını doğrulayabilir mi? */
      trustedByServer: this.license.trustsPublicKey(pub),
    };
  }

  /** İmzalama anahtarı yoksa oluşturma reddedilir (imzasız kayıt tutulmaz). */
  private requireSigner(): void {
    if (!this.signer.configured) {
      throw new HttpException(
        {
          message: 'Lisans imzalama anahtarı yapılandırılmamış: sunucuda LICENSE_SIGNING_KEY (Ed25519 özel anahtar ya da dosya yolu) tanımlayın.',
          code: 'SIGNING_KEY_MISSING',
        },
        HttpStatus.CONFLICT,
      );
    }
  }

  // ── Okuma ──

  private view(r: Record<string, unknown>, withKey = false): IssuedLicenseView {
    const expiresAt = (r.expires_text as string | null) ?? null;
    const daysLeft = expiresAt ? daysBetween(todayStr(), expiresAt) : null;
    const v: IssuedLicenseView = {
      id: r.id as string,
      kind: r.kind as IssuedLicenseKind,
      licenseCode: r.license_code as string,
      version: Number(r.version),
      previousId: (r.previous_id as string | null) ?? null,
      status: r.status as IssuedLicenseStatus,
      shopId: (r.shop_id as string | null) ?? null,
      shopName: (r.shop_name as string | null) ?? null,
      licensee: r.licensee as string,
      planKey: (r.plan_key as string | null) ?? null,
      limits: (r.limits as Record<string, number | null> | null) ?? null,
      features: (r.features as string[] | null) ?? null,
      maxBusinesses: r.max_businesses === null || r.max_businesses === undefined ? null : Number(r.max_businesses),
      expiresAt,
      daysLeft,
      expired: daysLeft !== null && daysLeft < 0,
      note: (r.note as string | null) ?? null,
      issuedById: (r.issued_by_id as string | null) ?? null,
      issuedByName: (r.issued_by_name as string | null) ?? null,
      issuedAt: new Date(r.created_at as string).toISOString(),
      revokedAt: r.revoked_at ? new Date(r.revoked_at as string).toISOString() : null,
      revokeReason: (r.revoke_reason as string | null) ?? null,
    };
    if (withKey) v.key = r.license_key as string;
    return v;
  }

  private static readonly SELECT = `SELECT il.*, il.expires_at::text AS expires_text, s.name AS shop_name
    FROM issued_licenses il LEFT JOIN shops s ON s.id = il.shop_id`;

  async list(f: ListIssuedLicensesDto): Promise<IssuedLicenseView[]> {
    const where: string[] = ['il.deleted_at IS NULL'];
    const params: unknown[] = [];
    const add = (v: unknown) => `$${params.push(v)}`;
    if (f.shopId) where.push(`il.shop_id = ${add(f.shopId)}`);
    if (f.kind) where.push(`il.kind = ${add(f.kind)}`);
    // Varsayılan: yalnız geçerli (etkin) sürümler; geçmiş için status=all/superseded/revoked.
    const status = f.status ?? 'active';
    if (status !== 'all') where.push(`il.status = ${add(status)}`);
    if (f.expiringInDays !== undefined) {
      where.push(
        `il.status = 'active' AND il.expires_at IS NOT NULL AND il.expires_at >= CURRENT_DATE AND il.expires_at <= CURRENT_DATE + ${add(f.expiringInDays)}::int`,
      );
    }
    if (f.expired) where.push(`il.status = 'active' AND il.expires_at IS NOT NULL AND il.expires_at < CURRENT_DATE`);
    if (f.q) {
      const like = add(`%${f.q.replace(/[\\%_]/g, '\\$&')}%`);
      where.push(`(il.licensee ILIKE ${like} OR s.name ILIKE ${like} OR il.license_code ILIKE ${like})`);
    }
    const rows: Record<string, unknown>[] = await this.ds.query(
      `${IssuedLicensesService.SELECT} WHERE ${where.join(' AND ')}
        ORDER BY il.expires_at ASC NULLS LAST, il.created_at DESC LIMIT ${add(f.limit ?? 200)}`,
      params,
    );
    return rows.map((r) => this.view(r));
  }

  /** Ayrıntı: anahtar dahil + sürüm geçmişi (aynı lisans kodunun bütün sürümleri). */
  async get(id: string): Promise<{ license: IssuedLicenseView; history: IssuedLicenseView[] }> {
    const [row]: Record<string, unknown>[] = await this.ds.query(
      `${IssuedLicensesService.SELECT} WHERE il.id = $1 AND il.deleted_at IS NULL`,
      [id],
    );
    if (!row) throw new NotFoundException('Lisans bulunamadı.');
    const history: Record<string, unknown>[] = await this.ds.query(
      `${IssuedLicensesService.SELECT} WHERE il.license_code = $1 AND il.deleted_at IS NULL ORDER BY il.version DESC`,
      [row.license_code],
    );
    return { license: this.view(row, true), history: history.map((h) => this.view(h)) };
  }

  /**
   * Süresi bitmek üzere (ya da dolmuş) işletmeler: abonelik bitişi bugünden `days` gün içinde olan etkin
   * işletmeler; limit/kullanım ve etkin lisansla birlikte ("süre uzat" / "ek limit" tek tık için).
   */
  async expiring(days = 30): Promise<ExpiringBusiness[]> {
    const shops: { id: string; name: string; plan: string; until: string }[] = await this.ds.query(
      `SELECT id, name, plan, subscription_until::text AS until FROM shops
        WHERE parent_shop_id IS NULL AND deleted_at IS NULL AND status = 'active' AND subscription_until IS NOT NULL
          AND subscription_until <= CURRENT_DATE + $1::int
        ORDER BY subscription_until ASC, name LIMIT 300`,
      [days],
    );
    if (!shops.length) return [];
    const lic: { id: string; shop_id: string; license_code: string; version: number; expires_text: string | null }[] =
      await this.ds.query(
        `SELECT id, shop_id, license_code, version, expires_at::text AS expires_text FROM issued_licenses
          WHERE kind = 'business' AND status = 'active' AND deleted_at IS NULL AND shop_id = ANY($1)`,
        [shops.map((s) => s.id)],
      );
    const byShop = new Map(lic.map((l) => [l.shop_id, l]));
    const today = todayStr();
    const out: ExpiringBusiness[] = [];
    for (const s of shops) {
      const acc = await this.limits.account(s.id);
      if (!acc) continue;
      const l = byShop.get(s.id);
      out.push({
        shopId: s.id,
        name: s.name,
        plan: s.plan,
        subscriptionUntil: s.until,
        daysLeft: daysBetween(today, s.until),
        limits: acc.limits,
        usage: acc.usage,
        over: acc.over,
        license: l ? { id: l.id, licenseCode: l.license_code, version: Number(l.version), expiresAt: l.expires_text } : null,
      });
    }
    return out;
  }

  // ── Yazma ──

  private newCode(prefix: 'LB' | 'LI'): string {
    return `${prefix}-${randomBytes(5).toString('hex').toUpperCase()}`;
  }

  /** Limit değerleri: verilenler yazılır, verilmeyenler `base`'ten kalır. */
  private mergeLimits(base: Limits, patch: Record<string, number | null> | undefined): Limits {
    const out: Limits = { ...base };
    if (patch) {
      const o = mergeOverride({}, patch);
      for (const k of LIMIT_KEYS) if (k in o) out[k] = o[k] as number | null;
    }
    return out;
  }

  private featureList(stored: unknown, patch: Record<string, boolean> | undefined): string[] {
    const merged = resolveFeatures(mergeFeatures(stored, patch ?? {}));
    return SHOP_FEATURES.filter((f) => merged[f]);
  }

  /** İşletme satırını kilitler ve okur (ana dükkân olmalı). */
  private async lockShop(m: EntityManager, shopId: string) {
    const [shop]: { id: string; name: string; plan: string; limits: unknown; features: unknown; parent_shop_id: string | null }[] =
      await m.query(
        `SELECT id, name, plan, limits, features, parent_shop_id FROM shops WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
        [shopId],
      );
    if (!shop) throw new NotFoundException('İşletme bulunamadı.');
    if (shop.parent_shop_id) {
      throw new BadRequestException('Lisans ana işletmeye verilir (şubeler ana işletmenin lisansını kullanır).');
    }
    return shop;
  }

  private async planExists(m: EntityManager, key: string): Promise<void> {
    const rows: unknown[] = await m.query(`SELECT 1 FROM plans WHERE key = $1 AND deleted_at IS NULL AND is_active`, [key]);
    if (!rows.length) throw new BadRequestException('Böyle bir (etkin) paket yok.');
  }

  /** Lisansın değerlerini işletmeye, süresini/paketini/özelliklerini şubelerine de yazar (aynı işlemde). */
  private async applyToShop(
    m: EntityManager,
    shopId: string,
    p: { limits: Limits; expiresAt: string; planKey: string | null; features: string[]; shopFeatures: unknown },
  ): Promise<void> {
    const own = Object.fromEntries(SHOP_FEATURES.map((f) => [f, p.features.includes(f)]));
    const feat = mergeFeatures(p.shopFeatures, own);
    await m.query(
      `UPDATE shops SET limits = $2::jsonb, subscription_until = $3::date, features = $4::jsonb,
              plan = COALESCE($5, plan), updated_at = now() WHERE id = $1`,
      [shopId, JSON.stringify(p.limits), p.expiresAt, JSON.stringify(feat), p.planKey],
    );
    await syncBranches(m, shopId, { subscriptionUntil: p.expiresAt, plan: p.planKey ?? undefined, features: own });
  }

  private sign(payload: BusinessLicensePayload): string {
    try {
      return this.signer.withKey((k) => signBusinessLicense(payload, k));
    } catch (e) {
      if (e instanceof SigningNotConfiguredError) this.requireSigner();
      throw new BadRequestException('Lisans imzalanamadı.');
    }
  }

  async create(dto: CreateIssuedLicenseDto, actor: AuthenticatedUser): Promise<IssuedLicenseView> {
    this.requireSigner();
    if (!validDate(dto.expiresAt)) throw new BadRequestException('Bitiş tarihi geçersiz.');
    if (dto.expiresAt < todayStr()) throw new BadRequestException('Bitiş tarihi geçmişte olamaz.');
    const id = await this.ds.transaction(async (m) => {
      const shop = await this.lockShop(m, dto.shopId);
      const active: unknown[] = await m.query(
        `SELECT 1 FROM issued_licenses WHERE shop_id = $1 AND kind = 'business' AND status = 'active' AND deleted_at IS NULL`,
        [shop.id],
      );
      if (active.length) {
        throw new ConflictException('Bu işletmenin geçerli bir lisansı var; yeni sürüm için mevcut lisansı düzenleyin.');
      }
      if (dto.planKey) await this.planExists(m, dto.planKey);
      const planKey = dto.planKey ?? shop.plan;
      const effective = await this.limits.limitsOf({ plan: planKey, limits: shop.limits }, m);
      const limits = this.mergeLimits(effective, dto.limits);
      const features = this.featureList(shop.features, dto.features);
      const code = this.newCode('LB');
      const payload: BusinessLicensePayload = {
        v: 1,
        id: code,
        version: 1,
        shopId: shop.id,
        licensee: shop.name,
        issuedAt: todayStr(),
        expiresAt: dto.expiresAt,
        plan: planKey,
        limits,
        features,
      };
      const key = this.sign(payload);
      const row = await m.save(
        m.create(IssuedLicense, {
          kind: 'business',
          licenseCode: code,
          version: 1,
          status: 'active',
          shopId: shop.id,
          licensee: shop.name,
          planKey,
          limits: { ...limits },
          features,
          expiresAt: dto.expiresAt,
          licenseKey: key,
          note: dto.note ?? null,
          issuedById: actor.id,
          issuedByName: actor.fullName?.slice(0, 120) ?? null,
        }),
      );
      await this.applyToShop(m, shop.id, {
        limits,
        expiresAt: dto.expiresAt,
        planKey: dto.planKey ?? null,
        features,
        shopFeatures: shop.features,
      });
      return row.id;
    });
    const out = (await this.get(id)).license;
    await this.audit.record({
      action: 'license.create',
      entity: 'issued_licenses',
      entityId: id,
      shopId: null,
      summary: `${out.licenseCode} v${out.version} işletme lisansı oluşturuldu (bitiş ${out.expiresAt}).`,
      changes: { licenseCode: out.licenseCode, version: out.version, targetShopId: out.shopId, expiresAt: out.expiresAt, planKey: out.planKey, limits: out.limits, features: out.features },
    });
    return out;
  }

  async revise(id: string, dto: ReviseIssuedLicenseDto, actor: AuthenticatedUser): Promise<IssuedLicenseView> {
    this.requireSigner();
    if (dto.expiresAt !== undefined && dto.extendDays !== undefined) {
      throw new BadRequestException('Bitiş tarihi ile uzatma günü birlikte verilemez.');
    }
    if (dto.expiresAt !== undefined) {
      if (!validDate(dto.expiresAt)) throw new BadRequestException('Bitiş tarihi geçersiz.');
      if (dto.expiresAt < todayStr()) throw new BadRequestException('Bitiş tarihi geçmişte olamaz.');
    }
    const newId = await this.ds.transaction(async (m) => {
      const [prev]: Record<string, unknown>[] = await m.query(
        `SELECT *, expires_at::text AS expires_text FROM issued_licenses WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
        [id],
      );
      if (!prev) throw new NotFoundException('Lisans bulunamadı.');
      if (prev.kind !== 'business') throw new BadRequestException('Kurulum lisansı düzenlenmez; yenisini üretin.');
      if (prev.status !== 'active') {
        throw new ConflictException('Yalnız geçerli (etkin) sürüm düzenlenebilir; bu lisans iptal edilmiş ya da yenisi var.');
      }
      const shop = await this.lockShop(m, prev.shop_id as string);
      if (dto.planKey) await this.planExists(m, dto.planKey);
      const base = (prev.expires_text as string | null) ?? todayStr();
      const expiresAt =
        dto.expiresAt ?? (dto.extendDays !== undefined ? addDays(base > todayStr() ? base : todayStr(), dto.extendDays) : base);
      const planKey = dto.planKey ?? (prev.plan_key as string | null);
      const prevLimits = resolveLimits(null, prev.limits);
      const limits = this.mergeLimits(prevLimits, dto.limits);
      const prevFeatures = (prev.features as string[] | null) ?? [];
      const features = this.featureList(
        Object.fromEntries(SHOP_FEATURES.map((f) => [f, prevFeatures.includes(f)])),
        dto.features,
      );
      const version = Number(prev.version) + 1;
      const payload: BusinessLicensePayload = {
        v: 1,
        id: prev.license_code as string,
        version,
        shopId: shop.id,
        licensee: prev.licensee as string,
        issuedAt: todayStr(),
        expiresAt,
        plan: planKey,
        limits,
        features,
      };
      const key = this.sign(payload);
      // Önce eski sürüm devre dışı (işletme başına tek etkin lisans indeksi), sonra yenisi.
      await m.query(`UPDATE issued_licenses SET status = 'superseded', updated_at = now() WHERE id = $1`, [id]);
      const row = await m.save(
        m.create(IssuedLicense, {
          kind: 'business',
          licenseCode: prev.license_code as string,
          version,
          previousId: id,
          status: 'active',
          shopId: shop.id,
          licensee: prev.licensee as string,
          planKey,
          limits: { ...limits },
          features,
          expiresAt,
          licenseKey: key,
          note: dto.note === undefined ? ((prev.note as string | null) ?? null) : dto.note,
          issuedById: actor.id,
          issuedByName: actor.fullName?.slice(0, 120) ?? null,
        }),
      );
      await this.applyToShop(m, shop.id, {
        limits,
        expiresAt,
        planKey: dto.planKey ?? null,
        features,
        shopFeatures: shop.features,
      });
      return row.id;
    });
    const out = (await this.get(newId)).license;
    await this.audit.record({
      action: 'license.revise',
      entity: 'issued_licenses',
      entityId: newId,
      shopId: null,
      summary: `${out.licenseCode} v${out.version} (önceki sürüm iptal) — bitiş ${out.expiresAt}.`,
      changes: {
        licenseCode: out.licenseCode,
        version: out.version,
        previousId: id,
        targetShopId: out.shopId,
        expiresAt: out.expiresAt,
        limits: out.limits,
        extendDays: dto.extendDays ?? null,
      },
    });
    return out;
  }

  async revoke(id: string, dto: RevokeIssuedLicenseDto, actor: AuthenticatedUser): Promise<{ license: IssuedLicenseView; appliedKeyCleared: boolean; limitsReset: boolean }> {
    let appliedKeyCleared = false;
    let limitsReset = false;
    await this.ds.transaction(async (m) => {
      const [row]: Record<string, unknown>[] = await m.query(
        `SELECT * FROM issued_licenses WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
        [id],
      );
      if (!row) throw new NotFoundException('Lisans bulunamadı.');
      if (row.status === 'revoked') throw new ConflictException('Bu lisans zaten iptal edilmiş.');
      if (row.status === 'superseded') {
        throw new ConflictException('Bu sürümün yerini yenisi aldı; iptal için güncel sürümü seçin.');
      }
      await m.query(
        `UPDATE issued_licenses SET status = 'revoked', revoked_at = now(), revoked_by_id = $2, revoke_reason = $3, updated_at = now() WHERE id = $1`,
        [id, actor.id, dto.reason ?? null],
      );
      if (row.kind === 'business' && dto.resetLimits && row.shop_id) {
        await this.lockShop(m, row.shop_id as string);
        await m.query(`UPDATE shops SET limits = '{}'::jsonb, updated_at = now() WHERE id = $1`, [row.shop_id]);
        limitsReset = true;
      }
      if (row.kind === 'installation') {
        const applied: { n: string }[] = await m.query(`SELECT COUNT(*) AS n FROM system_settings WHERE license_key = $1`, [row.license_key]);
        appliedKeyCleared = Number(applied[0]?.n ?? 0) > 0;
      }
    });
    // Etkin kurulum anahtarı iptal edildiyse kaldır (setKey kendi işlemini açar; yeniden doğrulama yapar).
    if (appliedKeyCleared) await this.license.setKey('');
    const out = (await this.get(id)).license;
    await this.audit.record({
      action: 'license.revoke',
      entity: 'issued_licenses',
      entityId: id,
      shopId: null,
      summary: `${out.licenseCode} v${out.version} iptal edildi.`,
      changes: { licenseCode: out.licenseCode, version: out.version, kind: out.kind, targetShopId: out.shopId, reason: dto.reason ?? null, limitsReset, appliedKeyCleared },
    });
    return { license: out, appliedKeyCleared, limitsReset };
  }

  /** Kurulum lisansı (STL1): aynı imzalama anahtarıyla; isteğe bağlı bu kurulumda hemen etkinleştirilir. */
  async createInstallation(dto: CreateInstallationLicenseDto, actor: AuthenticatedUser) {
    this.requireSigner();
    if (dto.expiresAt !== null) {
      if (!validDate(dto.expiresAt)) throw new BadRequestException('Bitiş tarihi geçersiz.');
      if (dto.expiresAt < todayStr()) throw new BadRequestException('Bitiş tarihi geçmişte olamaz.');
    }
    const trusted = this.license.trustsPublicKey(this.signer.publicKey());
    if (dto.apply && !trusted) {
      throw new BadRequestException(
        'Bu sunucu bu imzalama anahtarıyla üretilen kurulum lisansını doğrulayamaz: açık anahtarı (LICENSE_PUBLIC_KEY ya da gömülü liste) tanımlayın.',
      );
    }
    const code = this.newCode('LI');
    const payload: LicensePayload = {
      v: 1,
      id: code,
      licensee: dto.licensee,
      maxBusinesses: dto.maxBusinesses,
      expiresAt: dto.expiresAt,
      features: dto.features,
      issuedAt: todayStr(),
    };
    let key: string;
    try {
      key = this.signer.withKey((k) => signLicense(payload, k));
    } catch (e) {
      if (e instanceof SigningNotConfiguredError) this.requireSigner();
      throw new BadRequestException('Lisans imzalanamadı.');
    }
    const row = await this.ds.getRepository(IssuedLicense).save(
      this.ds.getRepository(IssuedLicense).create({
        kind: 'installation',
        licenseCode: code,
        version: 1,
        status: 'active',
        shopId: null,
        licensee: dto.licensee,
        features: dto.features,
        maxBusinesses: dto.maxBusinesses,
        expiresAt: dto.expiresAt,
        licenseKey: key,
        note: dto.note ?? null,
        issuedById: actor.id,
        issuedByName: actor.fullName?.slice(0, 120) ?? null,
      }),
    );
    let applied = false;
    if (dto.apply) {
      await this.license.setKey(key);
      applied = true;
    }
    await this.audit.record({
      action: 'license.installation.create',
      entity: 'issued_licenses',
      entityId: row.id,
      shopId: null,
      summary: `${code} kurulum lisansı üretildi (${dto.licensee}).`,
      changes: { licenseCode: code, licensee: dto.licensee, maxBusinesses: dto.maxBusinesses, expiresAt: dto.expiresAt, features: dto.features, applied },
    });
    return { license: (await this.get(row.id)).license, trustedByServer: trusted, applied };
  }
}
