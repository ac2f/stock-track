import { writeChanged } from '../../common/utils/update-columns.util';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { buildPaginatedResult, PaginatedResult } from '../../common/dto/paginated-result';
import { foldedWords, foldTr, phoneDigits, sqlFold, sqlPhoneDigits } from '../../common/utils/search.util';
import { defaultFeatures, mergeFeatures, resolveFeatures, ShopFeature, ShopFeatures } from '../../common/shop/shop-features';
import { Shop } from '../shops/entities/shop.entity';
import { BranchPatch, syncBranches } from '../licensing/branch-sync';
import { PlansService } from '../licensing/plans.service';
import { RESTORE_DAYS } from './business-removal.service';
import { PlatformSettingsService } from './platform-settings.service';
import { QueryBusinessesDto, UpdateBusinessAdminDto } from './dto/platform.dto';

export interface BusinessRow {
  id: string;
  name: string;
  status: string;
  isActive: boolean;
  plan: string;
  subscriptionUntil: string | null;
  /** Kiralama bitişine kalan gün (negatif: geçmiş); süresizse null. */
  daysLeft: number | null;
  province: string | null;
  district: string | null;
  phone: string | null;
  email: string | null;
  directoryVisible: boolean;
  createdAt: string;
  /** Şube ise ana dükkânı. */
  parentShopId: string | null;
  memberCount: number;
  machineCount: number;
  labels: string[];
  /** İş kolu etiketlerinin kimlikleri (süzgeç çipleri için). */
  labelIds: string[];
  /** Sistem sahibinin bu işletmeye açtığı özellikler. */
  features: ShopFeatures;
  adminNote: string | null;
  /** Yöneticiler (hesap sahibi): ad, e-posta, telefon. */
  admins: { fullName: string; email: string; phone: string | null }[];
  legalName: string | null;
  contactPerson: string | null;
  website: string | null;
  addressLine: string | null;
  owner: { id: string; name: string; kind: string; status: string; phone: string | null; email: string | null } | null;
  /** Ekibinden biri son 20 dakikada programı kullandı. */
  online: boolean;
  lastSeenAt: string | null;
  lastLoginAt: string | null;
  /** Ekibin son kaydettiği değişiklik (denetim kaydından; sistem sahibininkiler sayılmaz). */
  lastActivityAt: string | null;
  removedAt: string | null;
  /** Silinen işletmenin verisinin kalıcı silineceği an. */
  purgeAt: string | null;
}

export interface PlatformStats {
  total: number;
  pending: number;
  active: number;
  suspended: number;
  expiringSoon: number;
  expired: number;
  visibleInDirectory: number;
  online: number;
  removed: number;
  /** Onay bekleyen ya da bakılmamış (taslak) sahip kaydı. */
  ownersToReview: number;
}

const DAY = 86_400_000;
/** İşletmenin ekibi: kendisinin ve şubelerinin üyeleri ile sahibinin hesabı. `s`: işletme satırı. */
const TEAM = `(SELECT m.user_id FROM shop_members m JOIN shops b ON b.id = m.shop_id WHERE b.id = s.id OR b.parent_shop_id = s.id
  UNION SELECT o.user_id FROM business_owners o WHERE o.id = s.owner_id AND o.user_id IS NOT NULL)`;
/** Çevrimiçi: açık program en geç 15 dakikada bir oturumunu yeniler. */
const ONLINE = `EXISTS (SELECT 1 FROM user_sessions us WHERE us.revoked_at IS NULL AND us.issued_at > now() - interval '20 minutes' AND us.user_id IN ${TEAM})`;
/** Özelliğin varsayılanı açık mı? (süzgeçte yazılmamış değer buna göre sayılır) */
const defaultsOn = (feature: ShopFeature): boolean => defaultFeatures()[feature];
const today = () => new Date().toISOString().slice(0, 10);

/** Platform yöneticisi: kiralanan işletmeler — onay, askıya alma, kiralama süresi, notlar. */
@Injectable()
export class BusinessesService {
  constructor(
    @InjectRepository(Shop) private readonly shops: Repository<Shop>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly settings: PlatformSettingsService,
    private readonly plans: PlansService,
  ) {}

  /** Onaylar: etkin yapar; kiralama bitişi yoksa deneme süresi kadar verir. */
  async approve(id: string): Promise<BusinessRow> {
    const shop = await this.shops.findOne({ where: { id } });
    if (!shop) throw new NotFoundException('İşletme bulunamadı.');
    const before = { ...shop };
    const branch: BranchPatch = { status: { from: shop.status, to: 'active' } };
    shop.status = 'active';
    shop.isActive = true;
    if (!shop.subscriptionUntil) {
      const { trialDays } = await this.settings.get();
      if (trialDays > 0) {
        shop.subscriptionUntil = new Date(Date.now() + trialDays * DAY).toISOString().slice(0, 10);
        shop.plan = shop.plan === 'standard' ? 'deneme' : shop.plan;
        branch.subscriptionUntil = shop.subscriptionUntil;
        branch.plan = shop.plan;
      }
    }
    await this.saveWithBranches(before, shop, branch);
    // İşletmeyi onaylayan sahibini de görmüş ve onaylamıştır.
    if (shop.ownerId) {
      await this.dataSource.query(`UPDATE business_owners SET status = 'approved', updated_at = now() WHERE id = $1 AND status = 'pending'`, [shop.ownerId]);
    }
    return this.get(id);
  }

  async stats(): Promise<PlatformStats> {
    const [r]: Record<string, string>[] = await this.dataSource.query(
      `SELECT COUNT(*) AS total,
              COUNT(*) FILTER (WHERE status = 'pending') AS pending,
              COUNT(*) FILTER (WHERE status = 'active') AS active,
              COUNT(*) FILTER (WHERE status = 'suspended') AS suspended,
              COUNT(*) FILTER (WHERE status = 'active' AND subscription_until IS NOT NULL
                               AND subscription_until >= CURRENT_DATE AND subscription_until <= CURRENT_DATE + 7) AS expiring,
              COUNT(*) FILTER (WHERE status = 'active' AND subscription_until IS NOT NULL
                               AND subscription_until < CURRENT_DATE) AS expired,
              COUNT(*) FILTER (WHERE ${ONLINE}) AS online,
              (SELECT COUNT(*) FROM shops r WHERE r.deleted_at IS NOT NULL AND r.purged_at IS NULL) AS removed,
              (SELECT COUNT(*) FROM business_owners o WHERE o.deleted_at IS NULL AND o.status <> 'approved') AS owners,
              COUNT(*) FILTER (WHERE directory_visible AND status = 'active') AS visible
         FROM shops s WHERE deleted_at IS NULL`,
    );
    return {
      total: Number(r.total),
      pending: Number(r.pending),
      active: Number(r.active),
      suspended: Number(r.suspended),
      expiringSoon: Number(r.expiring),
      expired: Number(r.expired),
      visibleInDirectory: Number(r.visible),
      online: Number(r.online),
      removed: Number(r.removed),
      ownersToReview: Number(r.owners),
    };
  }

  async list(q: QueryBusinessesDto): Promise<PaginatedResult<BusinessRow>> {
    const where: string[] = [q.removed ? 's.deleted_at IS NOT NULL AND s.purged_at IS NULL' : 's.deleted_at IS NULL'];
    const params: unknown[] = [];
    const add = (v: unknown) => (params.push(v), `$${params.length}`);
    if (q.online) where.push(ONLINE);
    if (q.ownerId) where.push(`s.owner_id = ${add(q.ownerId)}::uuid`);
    if (q.status) where.push(`s.status = ${add(q.status)}`);
    if (q.province) where.push(`${sqlFold('s.province')} = ${add(foldTr(q.province))}`);
    if (q.district) where.push(`${sqlFold('s.district')} = ${add(foldTr(q.district))}`);
    if (q.expiring) where.push(`s.subscription_until IS NOT NULL AND s.subscription_until <= CURRENT_DATE + 7`);
    if (q.labelId) {
      where.push(
        `EXISTS (SELECT 1 FROM shop_labels sl WHERE sl.shop_id = s.id AND sl.label_id = ${add(q.labelId)}::uuid)`,
      );
    }
    if (q.feature) {
      // Yazılmamış özellik varsayılanına düşer: açık olanlar = yazılı true ya da varsayılanı açık ve false yazılmamış.
      const def =
        q.feature === 'advancedFinance' ? (await this.settings.get()).advancedFinance : defaultsOn(q.feature);
      where.push(
        def
          ? `COALESCE((s.features ->> ${add(q.feature)})::boolean, true) = true`
          : `COALESCE((s.features ->> ${add(q.feature)})::boolean, false) = true`,
      );
    }
    for (const w of foldedWords(q.search)) {
      const p = add(`%${w}%`);
      const digits = phoneDigits(w);
      const tel = (col: string) => (digits ? ` OR ${sqlPhoneDigits(col)} LIKE ${add(`%${digits}%`)}` : '');
      where.push(
        `(${sqlFold('s.name')} LIKE ${p} ESCAPE '\\' OR ${sqlFold('s.legal_name')} LIKE ${p} ESCAPE '\\'
          OR ${sqlFold('s.email')} LIKE ${p} ESCAPE '\\' OR ${sqlFold('s.phone')} LIKE ${p} ESCAPE '\\'${tel('s.phone')}
          OR ${sqlFold('s.province')} LIKE ${p} ESCAPE '\\' OR ${sqlFold('s.district')} LIKE ${p} ESCAPE '\\'
          OR EXISTS (SELECT 1 FROM business_owners o WHERE o.id = s.owner_id AND o.deleted_at IS NULL AND (${sqlFold('o.name')} LIKE ${p} ESCAPE '\\' OR ${sqlFold('o.phone')} LIKE ${p} ESCAPE '\\'${tel('o.phone')})))`,
      );
    }
    const cond = where.join(' AND ');
    const [{ n }]: { n: string }[] = await this.dataSource.query(`SELECT COUNT(*) AS n FROM shops s WHERE ${cond}`, params);
    const rows: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT s.* FROM shops s WHERE ${cond}
        ORDER BY (s.status = 'pending') DESC, s.created_at DESC
        LIMIT ${add(q.limit)} OFFSET ${add(q.skip)}`,
      params,
    );
    const items = await this.decorate(rows.map((r) => String(r.id)));
    return buildPaginatedResult(items, Number(n), q.page, q.limit);
  }

  async get(id: string): Promise<BusinessRow> {
    const [row] = await this.decorate([id]);
    if (!row) throw new NotFoundException('İşletme bulunamadı.');
    return row;
  }

  async update(id: string, dto: UpdateBusinessAdminDto): Promise<BusinessRow> {
    const shop = await this.shops.findOne({ where: { id } });
    if (!shop) throw new NotFoundException('İşletme bulunamadı.');
    const before = { ...shop };
    const branch: BranchPatch = {};
    if (dto.status !== undefined) {
      branch.status = { from: shop.status, to: dto.status };
      shop.status = dto.status;
    }
    let planChanged: Awaited<ReturnType<PlansService['byKey']>> = null;
    if (dto.plan !== undefined) {
      const key = dto.plan || 'standard';
      const plan = await this.plans.byKey(key);
      if (!plan) throw new BadRequestException('Böyle bir paket yok. Önce Paketler bölümünden tanımlayın.');
      if (key !== shop.plan) planChanged = plan;
      shop.plan = key;
    }
    if (dto.subscriptionUntil !== undefined) {
      if (dto.subscriptionUntil && Number.isNaN(Date.parse(dto.subscriptionUntil))) {
        throw new BadRequestException('Geçersiz tarih.');
      }
      shop.subscriptionUntil = dto.subscriptionUntil;
    }
    if (dto.extendDays !== undefined) {
      const base = shop.subscriptionUntil && shop.subscriptionUntil >= today() ? shop.subscriptionUntil : today();
      shop.subscriptionUntil = new Date(Date.parse(base) + dto.extendDays * DAY).toISOString().slice(0, 10);
    }
    if (dto.adminNote !== undefined) shop.adminNote = dto.adminNote?.trim() || null;
    if (dto.isActive !== undefined) shop.isActive = dto.isActive;
    if (dto.directoryVisible !== undefined) shop.directoryVisible = dto.directoryVisible;
    if (dto.features !== undefined) {
      shop.features = mergeFeatures(shop.features, dto.features);
      branch.features = mergeFeatures({}, dto.features);
    }
    if (planChanged) {
      // Paket değişince paketin açık/kapalı yazdığı özellikler uygulanır (aynı istekte elle verilenler ezer);
      // süre tanımlıysa ve bitiş elle verilmediyse bitiş paket süresi kadar ileri alınır.
      shop.features = mergeFeatures(shop.features, { ...planChanged.features, ...(dto.features ?? {}) });
      branch.features = mergeFeatures({}, { ...planChanged.features, ...(dto.features ?? {}) });
      if (planChanged.durationDays && dto.subscriptionUntil === undefined && dto.extendDays === undefined) {
        shop.subscriptionUntil = new Date(Date.now() + planChanged.durationDays * DAY).toISOString().slice(0, 10);
      }
    }
    if (planChanged) branch.plan = shop.plan;
    if (planChanged?.durationDays || dto.subscriptionUntil !== undefined || dto.extendDays !== undefined) {
      branch.subscriptionUntil = shop.subscriptionUntil ?? null;
    }
    await this.saveWithBranches(before, shop, branch);
    return this.get(id);
  }

  /** İşletmeyi kaydeder; kiralama değişikliği aynı işlemde şubelerine de yazılır (şubenin şubesi olmaz). */
  private async saveWithBranches(before: Partial<Shop>, shop: Shop, branch: BranchPatch): Promise<void> {
    await this.dataSource.transaction(async (m) => {
      await writeChanged(m.getRepository(Shop), before, shop);
      await syncBranches(m, shop.id, branch);
    });
  }

  private async decorate(ids: string[]): Promise<BusinessRow[]> {
    if (!ids.length) return [];
    const [shops, members, machines, labels, admins, activity] = await Promise.all([
      this.dataSource.query(`SELECT *, subscription_until::text AS subscription_until_text FROM shops WHERE id = ANY($1)`, [ids]) as Promise<Record<string, unknown>[]>,
      this.dataSource.query(
        `SELECT shop_id, COUNT(*) AS n FROM shop_members WHERE shop_id = ANY($1) GROUP BY shop_id`,
        [ids],
      ) as Promise<{ shop_id: string; n: string }[]>,
      this.dataSource.query(
        `SELECT shop_id, COUNT(*) AS n FROM machines WHERE shop_id = ANY($1) AND deleted_at IS NULL GROUP BY shop_id`,
        [ids],
      ) as Promise<{ shop_id: string; n: string }[]>,
      this.dataSource.query(
        `SELECT sl.shop_id, bl.id, bl.name FROM shop_labels sl
           JOIN business_labels bl ON bl.id = sl.label_id AND bl.deleted_at IS NULL
          WHERE sl.shop_id = ANY($1) ORDER BY bl.sort_order, bl.name`,
        [ids],
      ) as Promise<{ shop_id: string; id: string; name: string }[]>,
      this.dataSource.query(
        `SELECT m.shop_id, u.full_name, u.email, u.phone FROM shop_members m
           JOIN users u ON u.id = m.user_id AND u.deleted_at IS NULL
          WHERE m.shop_id = ANY($1) AND m.is_admin ORDER BY u.full_name`,
        [ids],
      ) as Promise<{ shop_id: string; full_name: string; email: string; phone: string | null }[]>,
      this.dataSource.query(
        `SELECT s.id, ${ONLINE} AS online, l.seen, l.login, a.at AS activity,
                CASE WHEN o.id IS NOT NULL THEN jsonb_build_object('id', o.id, 'name', o.name, 'kind', o.kind, 'status', o.status, 'phone', o.phone, 'email', o.email) END AS owner
           FROM shops s
           LEFT JOIN business_owners o ON o.id = s.owner_id AND o.deleted_at IS NULL
           LEFT JOIN LATERAL (SELECT max(us.issued_at) AS seen, max(us.created_at) AS login FROM user_sessions us WHERE us.user_id IN ${TEAM}) l ON true
           LEFT JOIN LATERAL (SELECT x.created_at AS at FROM audit_logs x WHERE x.shop_id = s.id AND x.user_id IS NOT NULL AND (x.actor_role <> 'owner' OR x.user_id = o.user_id)
                               ORDER BY x.created_at DESC LIMIT 1) a ON true
          WHERE s.id = ANY($1)`,
        [ids],
      ) as Promise<{ id: string; online: boolean; seen: Date | null; login: Date | null; activity: Date | null; owner: BusinessRow['owner'] }[]>,
    ]);
    const act = new Map(activity.map((r) => [r.id, r]));
    const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : null);
    const platform = await this.settings.get();
    const group = <T extends { shop_id: string }>(rows: T[]) => {
      const m = new Map<string, T[]>();
      for (const r of rows) m.set(r.shop_id, [...(m.get(r.shop_id) ?? []), r]);
      return m;
    };
    const mem = new Map(members.map((r) => [r.shop_id, Number(r.n)]));
    const mac = new Map(machines.map((r) => [r.shop_id, Number(r.n)]));
    const lab = group(labels);
    const adm = group(admins);
    const byId = new Map(shops.map((s) => [String(s.id), s]));
    const now = Date.parse(today());
    return ids
      .map((id) => byId.get(id))
      .filter((s): s is Record<string, unknown> => !!s)
      .map((s) => {
        const until = s.subscription_until_text ? String(s.subscription_until_text).slice(0, 10) : null;
        return {
          id: String(s.id),
          name: String(s.name),
          status: String(s.status),
          isActive: Boolean(s.is_active),
          plan: String(s.plan),
          subscriptionUntil: until,
          daysLeft: until ? Math.round((Date.parse(until) - now) / DAY) : null,
          province: (s.province as string) ?? null,
          district: (s.district as string) ?? null,
          phone: (s.phone as string) ?? null,
          email: (s.email as string) ?? null,
          directoryVisible: Boolean(s.directory_visible),
          createdAt: new Date(s.created_at as string).toISOString(),
          parentShopId: (s.parent_shop_id as string | null) ?? null,
          memberCount: mem.get(String(s.id)) ?? 0,
          machineCount: mac.get(String(s.id)) ?? 0,
          labels: (lab.get(String(s.id)) ?? []).map((l) => l.name),
          labelIds: (lab.get(String(s.id)) ?? []).map((l) => l.id),
          features: resolveFeatures(s.features, { advancedFinance: platform.advancedFinance }),
          adminNote: (s.admin_note as string) ?? null,
          admins: (adm.get(String(s.id)) ?? []).map((a) => ({ fullName: a.full_name, email: a.email, phone: a.phone })),
          legalName: (s.legal_name as string) ?? null,
          contactPerson: (s.contact_person as string) ?? null,
          website: (s.website as string) ?? null,
          addressLine: (s.address_line as string) ?? null,
          owner: act.get(String(s.id))?.owner ?? null,
          online: !!act.get(String(s.id))?.online && !s.deleted_at,
          lastSeenAt: iso(act.get(String(s.id))?.seen),
          lastLoginAt: iso(act.get(String(s.id))?.login),
          lastActivityAt: iso(act.get(String(s.id))?.activity),
          removedAt: iso(s.deleted_at),
          purgeAt: s.deleted_at ? new Date(new Date(s.deleted_at as string).getTime() + RESTORE_DAYS * DAY).toISOString() : null,
        };
      });
  }
}

