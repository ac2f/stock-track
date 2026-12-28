import { HttpException, HttpStatus, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import {
  branchUsage,
  canAdd,
  DEFAULT_LIMITS,
  LimitKey,
  limitReachedMessage,
  LimitSummary,
  LIMIT_KEYS,
  Limits,
  resolveLimits,
  summarize,
  Usage,
  UsageKind,
  USAGE_KIND_CODE,
  USAGE_KIND_KEY,
} from '../../common/licensing/limits';
import { ACTIVE_CUSTOMER_SQL, PENDING_QUOTE_SQL, PRICE_STRATEGY_SQL, SHOWCASE_FEATURED_SQL, STOCK_ITEM_SQL } from '../../common/licensing/usage-sql';
import { ShopContext } from '../../common/shop/shop-context';
import type { SyncConfig } from '../../config/configuration';

/** Sorgu çalıştırabilen her şey (veri kaynağı ya da işlem içindeki yönetici). */
type Q = Pick<DataSource | EntityManager, 'query'>;

export interface RootShop {
  id: string;
  name: string;
  plan: string;
  limits: unknown;
}

export interface AccountLimits extends LimitSummary {
  /** İşletmenin ana dükkânı (limitler ona yazılır). */
  rootId: string;
  rootName: string;
  /** İstenen dükkân bir şube mi? */
  isBranch: boolean;
  plan: { key: string; name: string | null; priceText: string | null };
  /** Çalışan sayısına girmeyen hesap sahibi (ana dükkânın ilk yöneticisi). */
  holder: { userId: string; fullName: string } | null;
}

/** Girişte kullanıcının bağlı olduğu bir işletmenin cihaz durumu. */
export interface DeviceGroup {
  rootId: string;
  rootName: string;
  limit: number | null;
  used: number;
  /** Kullanıcı bu işletmenin (herhangi bir dükkânının) yöneticisi mi? Başkasının oturumunu kapatabilir. */
  isAdmin: boolean;
}

/** Sınır dolunca: 409 + makinenin okuyacağı kod ve ayrıntı. */
export class LimitReachedException extends HttpException {
  constructor(key: LimitKey, limit: number, used: number) {
    super(
      { message: limitReachedMessage(key, limit, used), code: 'LIMIT_REACHED', details: { key, limit, used } },
      HttpStatus.CONFLICT,
    );
  }
}

/**
 * Kullanım limiti (stok/cari/teklif) dolunca: 409 + makinenin okuyacağı kod (STOCK_LIMIT, CUSTOMER_LIMIT,
 * QUOTE_LIMIT) ve ayrıntı. Mevcut veri etkilenmez; yalnız YENİ ekleme reddedilir.
 */
export class UsageLimitException extends HttpException {
  constructor(kind: UsageKind, limit: number, used: number, add: number) {
    const key = USAGE_KIND_KEY[kind];
    super(
      { message: limitReachedMessage(key, limit, used, add), code: USAGE_KIND_CODE[kind], details: { key, limit, used, add } },
      HttpStatus.CONFLICT,
    );
  }
}

/**
 * Vitrinde öne çıkarma hakkı dolunca: 409 + `SHOWCASE_LIMIT`. Limit şube başınadır (`used` o dükkânın öğe sayısı).
 */
export class ShowcaseLimitException extends HttpException {
  constructor(limit: number, used: number) {
    super(
      {
        message: limitReachedMessage('showcaseFeatured', limit, used),
        code: 'SHOWCASE_LIMIT',
        details: { key: 'showcaseFeatured', limit, used },
      },
      HttpStatus.CONFLICT,
    );
  }
}

/** Grup (ana dükkân + şubeleri) koşulu: `$n` ana dükkânın kimliği. */
const GROUP = (p: string) => `(s.id = ${p} OR s.parent_shop_id = ${p}) AND s.deleted_at IS NULL`;

/** Oturum hâlâ geçerli mi (iptal yok, süresi geçmemiş, kullanıcı etkin, parola sonradan değişmemiş). */
export const LIVE_SESSION_SQL = `us.revoked_at IS NULL AND us.deleted_at IS NULL AND us.expires_at > now()
  AND u.is_active AND u.deleted_at IS NULL
  AND (u.password_changed_at IS NULL OR date_trunc('second', us.issued_at) >= date_trunc('second', u.password_changed_at))`;

/**
 * İşletme başına limitler ve kullanım. Sayımlar her istekte veritabanından yapılır (önbelleksiz): sınır
 * kontrolü eşzamanlı isteklerde de doğru olsun diye ana dükkân satırı kilitlenir (lockRoot).
 */
@Injectable()
export class LimitsService {
  private readonly replica: boolean;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Optional() config?: ConfigService,
  ) {
    this.replica = config?.get<SyncConfig>('sync')?.role === 'replica';
  }

  /** Dükkânın ait olduğu işletme (ana dükkân). Şubenin şubesi olmaz: tek düzey. */
  async rootOf(shopId: string, q: Q = this.dataSource): Promise<RootShop | null> {
    let id = shopId;
    // En çok birkaç adım: bozuk veride (döngü) takılmasın.
    for (let depth = 0; depth < 4; depth++) {
      const rows: { id: string; name: string; plan: string; limits: unknown; parent_shop_id: string | null }[] =
        await q.query(`SELECT id, name, plan, limits, parent_shop_id FROM shops WHERE id = $1 AND deleted_at IS NULL`, [id]);
      const row = rows[0];
      if (!row) return null;
      if (!row.parent_shop_id || row.parent_shop_id === row.id) {
        return { id: row.id, name: row.name, plan: row.plan, limits: row.limits };
      }
      id = row.parent_shop_id;
    }
    return null;
  }

  /**
   * Ana dükkân satırını işlem sonuna dek kilitler: aynı işletmeye aynı anda iki üye/şube/oturum eklenirken
   * ikincisi birincinin bitmesini bekler ve güncel sayıyı görür (yarış durumunda limit aşılmaz).
   */
  async lockRoot(m: EntityManager, rootId: string): Promise<void> {
    await m.query(`SELECT id FROM shops WHERE id = $1 FOR UPDATE`, [rootId]);
  }

  async limitsOf(root: Pick<RootShop, 'plan' | 'limits'>, q: Q = this.dataSource): Promise<Limits> {
    const rows: Record<string, number | null>[] = await q.query(
      `SELECT max_branches, max_employees, max_devices, max_stock_items, max_pending_quotes, max_customers, max_showcase_featured,
              max_price_strategies
         FROM plans WHERE key = $1 AND deleted_at IS NULL`,
      [root.plan],
    );
    const p = rows[0];
    return resolveLimits(
      p
        ? {
            branches: p.max_branches,
            employees: p.max_employees,
            devices: p.max_devices,
            stockItems: p.max_stock_items,
            pendingQuotes: p.max_pending_quotes,
            customers: p.max_customers,
            showcaseFeatured: p.max_showcase_featured,
            priceStrategies: p.max_price_strategies,
          }
        : null,
      root.limits,
    );
  }

  /** Hesap sahibi: ana dükkânın ilk eklenen (etkin, silinmemiş) yöneticisi. Çalışan sayılmaz. */
  async holderOf(rootId: string, q: Q = this.dataSource): Promise<{ userId: string; fullName: string } | null> {
    const rows: { user_id: string; full_name: string }[] = await q.query(
      `SELECT m.user_id, u.full_name FROM shop_members m JOIN users u ON u.id = m.user_id
        WHERE m.shop_id = $1 AND m.is_admin AND u.deleted_at IS NULL AND u.role <> 'owner'
        ORDER BY m.created_at, m.id LIMIT 1`,
      [rootId],
    );
    return rows[0] ? { userId: rows[0].user_id, fullName: rows[0].full_name } : null;
  }

  /** Tüm kullanımlar (Ekip/Platform ekranı). */
  async usage(rootId: string, q: Q = this.dataSource): Promise<Usage> {
    return (await this.usageOf(rootId, LIMIT_KEYS, q)) as Usage;
  }

  /** Yalnız istenen anahtarların kullanımı (sınır kontrolü gereksiz sayım yapmasın); istenmeyen 0 kalır. */
  async usageOf(rootId: string, keys: readonly LimitKey[], q: Q = this.dataSource): Promise<Usage> {
    const want = new Set(keys);
    const zero = async () => [{ n: '0' }];
    // Kullanım limitlerinin sayımı: grubun (ana dükkân + şubeler) TOPLAMI; tanımlar common/licensing/usage-sql.ts.
    const grouped = (def: { table: string; where: string }) =>
      q.query(
        `SELECT COUNT(*) AS n FROM ${def.table} t
          WHERE t.shop_id IN (SELECT s.id FROM shops s WHERE ${GROUP('$1')}) AND ${def.where}`,
        [rootId],
      ) as Promise<{ n: string }[]>;
    const [b, e, d, st, pq, cu, sf, nt, ps]: { n: string }[][] = await Promise.all([
      want.has('branches')
        ? q.query(`SELECT COUNT(*) AS n FROM shops WHERE parent_shop_id = $1 AND deleted_at IS NULL AND is_active`, [rootId])
        : zero(),
      want.has('employees')
        ? q.query(
            `SELECT COUNT(DISTINCT m.user_id) AS n
           FROM shop_members m JOIN shops s ON s.id = m.shop_id JOIN users u ON u.id = m.user_id
          WHERE ${GROUP('$1')} AND u.deleted_at IS NULL AND u.is_active AND u.role <> 'owner'
            AND m.user_id IS DISTINCT FROM (
              SELECT m2.user_id FROM shop_members m2 JOIN users u2 ON u2.id = m2.user_id
               WHERE m2.shop_id = $1 AND m2.is_admin AND u2.deleted_at IS NULL AND u2.role <> 'owner'
               ORDER BY m2.created_at, m2.id LIMIT 1)`,
            [rootId],
          )
        : zero(),
      want.has('devices')
        ? q.query(
            `SELECT COUNT(*) AS n FROM user_sessions us JOIN users u ON u.id = us.user_id
          WHERE ${LIVE_SESSION_SQL} AND u.role <> 'owner'
            AND us.user_id IN (SELECT m.user_id FROM shop_members m JOIN shops s ON s.id = m.shop_id WHERE ${GROUP('$1')})`,
            [rootId],
          )
        : zero(),
      want.has('stockItems') ? grouped(STOCK_ITEM_SQL) : zero(),
      want.has('pendingQuotes') ? grouped(PENDING_QUOTE_SQL) : zero(),
      want.has('customers') ? grouped(ACTIVE_CUSTOMER_SQL) : zero(),
      // Şube başına limit: kullanım, gruptaki dükkânlar arasında en çok öne çıkarılanın sayısıdır.
      want.has('showcaseFeatured')
        ? (q.query(
            `SELECT COALESCE(MAX(c.n), 0) AS n FROM (
               SELECT t.shop_id, COUNT(*) AS n FROM ${SHOWCASE_FEATURED_SQL.table} t
                WHERE t.shop_id IN (SELECT s.id FROM shops s WHERE ${GROUP('$1')}) AND ${SHOWCASE_FEATURED_SQL.where}
                GROUP BY t.shop_id) c`,
            [rootId],
          ) as Promise<{ n: string }[]>)
        : zero(),
      want.has('notificationsPerDay') ? this.notificationsToday(rootId, q) : zero(),
      want.has('priceStrategies') ? grouped(PRICE_STRATEGY_SQL) : zero(),
    ]);
    return {
      branches: branchUsage(Number(b[0].n)),
      employees: Number(e[0].n),
      devices: Number(d[0].n),
      stockItems: Number(st[0].n),
      pendingQuotes: Number(pq[0].n),
      customers: Number(cu[0].n),
      showcaseFeatured: Number(sf[0].n),
      notificationsPerDay: Number(nt[0].n),
      priceStrategies: Number(ps[0].n),
    };
  }

  /** Bugün (işletme saat diliminde) kuyruğa alınan ya da giden müşteri bildirimleri; grubun toplamı. Atlananlar sayılmaz. */
  private notificationsToday(rootId: string, q: Q): Promise<{ n: string }[]> {
    return q.query(
      `SELECT COUNT(*) AS n FROM customer_notice_log l
        WHERE l.shop_id IN (SELECT s.id FROM shops s WHERE ${GROUP('$1')})
          AND l.status IN ('pending', 'retry', 'sent')
          AND l.created_at >= (date_trunc('day', now() AT TIME ZONE $2) AT TIME ZONE $2)`,
      [rootId, process.env.SUBSCRIPTION_REMINDER_TZ || 'Europe/Istanbul'],
    ) as Promise<{ n: string }[]>;
  }

  /** Ekip ve Platform ekranı: işletmenin paketi, limitleri, kullanımı, kalan hakları ve aşımları. */
  async account(shopId: string): Promise<AccountLimits | null> {
    const root = await this.rootOf(shopId);
    if (!root) return null;
    const [limits, usage, holder, plans] = await Promise.all([
      this.limitsOf(root),
      this.usage(root.id),
      this.holderOf(root.id),
      this.dataSource.query(`SELECT name, price_text FROM plans WHERE key = $1 AND deleted_at IS NULL`, [root.plan]) as Promise<
        { name: string; price_text: string | null }[]
      >,
    ]);
    return {
      ...summarize(limits, usage),
      rootId: root.id,
      rootName: root.name,
      isBranch: root.id !== shopId,
      plan: { key: root.plan, name: plans[0]?.name ?? null, priceText: plans[0]?.price_text ?? null },
      holder,
    };
  }

  /**
   * İşlem içinde, ana dükkân KİLİTLİYKEN: bu kişi eklenirse çalışan sayısı limiti aşar mı? Aşarsa 409.
   *  - Kişi gruptaki başka bir dükkânda zaten etkin üyeyse (sayılıyor) yeni hak harcamaz.
   *  - Hesap sahibi sayılmaz; grubun henüz hesap sahibi yoksa ana dükkâna eklenen ilk yönetici hesap sahibi olur.
   */
  async assertEmployeeSlot(
    m: EntityManager,
    rootId: string,
    opts: { userId?: string | null; becomesHolder?: boolean },
  ): Promise<void> {
    const root = await this.rootOf(rootId, m);
    if (!root) return;
    const holder = await this.holderOf(root.id, m);
    if (opts.userId) {
      if (holder?.userId === opts.userId) return;
      const counted: unknown[] = await m.query(
        `SELECT 1 FROM shop_members m JOIN shops s ON s.id = m.shop_id JOIN users u ON u.id = m.user_id
          WHERE ${GROUP('$1')} AND m.user_id = $2 AND u.is_active AND u.deleted_at IS NULL LIMIT 1`,
        [root.id, opts.userId],
      );
      if (counted.length) return;
    }
    if (!holder && opts.becomesHolder) return;
    const [limits, usage] = await Promise.all([this.limitsOf(root, m), this.usageOf(root.id, ['employees'], m)]);
    if (!canAdd(limits.employees, usage.employees)) {
      throw new LimitReachedException('employees', limits.employees!, usage.employees);
    }
  }

  /** İşlem içinde, ana dükkân KİLİTLİYKEN: bir şube daha açılabilir mi? Açılamazsa 409. */
  async assertBranchSlot(m: EntityManager, rootId: string): Promise<void> {
    const root = await this.rootOf(rootId, m);
    if (!root) return;
    const [limits, usage] = await Promise.all([this.limitsOf(root, m), this.usageOf(root.id, ['branches'], m)]);
    if (!canAdd(limits.branches, usage.branches)) {
      throw new LimitReachedException('branches', limits.branches!, usage.branches);
    }
  }

  /**
   * KULLANIM LİMİTİ KANCASI (stok/cari/teklif): `count` kayıt daha eklenebilir mi? Eklenemezse 409
   * `UsageLimitException` (kod STOCK_LIMIT | CUSTOMER_LIMIT | QUOTE_LIMIT, Türkçe ileti).
   *
   * Ekleme yapan HER yol çağırmalıdır (tekil, toplu, içe aktarma, dönüşüm, sayım düzeltmesi ...):
   *   await this.limits.assertCanAdd(ShopContext.requireShopId(), 'stock', n, manager);
   *
   * - `m` (ekleme işleminin EntityManager'ı) VERİLİRSE ana dükkân satırı `FOR UPDATE` kilitlenir ve sayım o işlemde
   *   yapılır: eşzamanlı iki istek aynı son hakkı alamaz (kilit işlem bitince kalkar; kontrolü eklemeden HEMEN
   *   önce, aynı işlemde yapın). Verilmezse kilitsiz, yalnız ön kontrol olur (toplu girişte işlem öncesi erken ret).
   * - Sayım işletmenin (ana dükkân + şubeler) toplamıdır; tanımlar common/licensing/usage-sql.ts.
   * - Sistem sahibi (oturumdaki kullanıcı ya da verilen `actorId`, role=owner) muaftır. Yerel sunucuda (replika) denetlenmez: işlem merkeze
   *   yeniden oynatılırken merkez denetler; reddedilen işlem giden kutusunda "reddedildi" olarak KALIR (kaybolmaz),
   *   limit yükselince/yer açılınca yeniden denenebilir (docs/SYNC.md).
   * - Mevcut veri asla silinmez/kilitlenmez; limit zaten aşılmışsa yalnız yeni ekleme reddedilir.
   */
  async assertCanAdd(shopId: string, kind: UsageKind, count = 1, m?: EntityManager, actorId?: string): Promise<void> {
    if (this.replica || !Number.isFinite(count) || count <= 0) return;
    const q: Q = m ?? this.dataSource;
    if (await this.actorIsOwner(q, actorId)) return;
    const root = await this.rootOf(shopId, q);
    if (!root) return;
    if (m) await this.lockRoot(m, root.id);
    const key = USAGE_KIND_KEY[kind];
    const [limits, usage] = await Promise.all([this.limitsOf(root, q), this.usageOf(root.id, [key], q)]);
    if (!canAdd(limits[key], usage[key], count)) {
      throw new UsageLimitException(kind, limits[key]!, usage[key], count);
    }
  }

  /**
   * Fiyat stratejisi kancası: işletme (ana dükkân + şubeler) bir strateji daha ekleyebilir mi? Ekleme işleminin içinde
   * çağrılır (ana dükkân kilitlenir). Sınır sonradan düştüyse var olanlar durur, yalnız yenisi reddedilir. Sistem
   * sahibi muaf değildir. Yerelde denetlenmez: aktarılırken merkez denetler.
   */
  async assertStrategySlot(m: EntityManager, shopId: string): Promise<void> {
    if (this.replica) return;
    const root = await this.rootOf(shopId, m);
    if (!root) return;
    await this.lockRoot(m, root.id);
    const [limits, usage] = await Promise.all([this.limitsOf(root, m), this.usageOf(root.id, ['priceStrategies'], m)]);
    if (!canAdd(limits.priceStrategies, usage.priceStrategies)) {
      throw new LimitReachedException('priceStrategies', limits.priceStrategies!, usage.priceStrategies);
    }
  }

  /** İşletmenin strateji hakkı (Fiyat Stratejileri ekranı). */
  async strategySlots(shopId: string): Promise<{ limit: number | null; used: number }> {
    const root = await this.rootOf(shopId);
    if (!root) return { limit: DEFAULT_LIMITS.priceStrategies, used: 0 };
    const [limits, usage] = await Promise.all([this.limitsOf(root), this.usageOf(root.id, ['priceStrategies'])]);
    return { limit: limits.priceStrategies, used: usage.priceStrategies };
  }

  /**
   * Vitrin öne çıkarma kancası: BU dükkân (şube) bir öğe daha öne çıkarabilir mi? Limit işletmenin paketinden/özel
   * değerinden okunur, ama sayım yalnız bu dükkânındır (şube başına). Ana dükkân kilitlenir: aynı anda iki istek
   * son hakkı alamaz. Sistem sahibi muaf değildir (kendi vitrini yok; yetki hizmette). Yerelde denetlenmez
   * (vitrin yalnız merkezde yazılır).
   */
  async assertShowcaseSlot(m: EntityManager, shopId: string, exceptItemId?: string): Promise<void> {
    if (this.replica) return;
    const root = await this.rootOf(shopId, m);
    if (!root) return;
    await this.lockRoot(m, root.id);
    const limits = await this.limitsOf(root, m);
    const limit = limits.showcaseFeatured;
    if (limit === null) return;
    const [{ n }]: { n: string }[] = await m.query(
      `SELECT COUNT(*) AS n FROM ${SHOWCASE_FEATURED_SQL.table} t
        WHERE t.shop_id = $1 AND ${SHOWCASE_FEATURED_SQL.where} AND ($2::uuid IS NULL OR t.id <> $2::uuid)`,
      [shopId, exceptItemId ?? null],
    );
    if (!canAdd(limit, Number(n))) throw new ShowcaseLimitException(limit, Number(n));
  }

  /** Dükkânın vitrin hakkı: { limit, used, remaining } (Profil ve vitrin ekranı). */
  async showcaseSlots(shopId: string): Promise<{ limit: number | null; used: number; remaining: number | null }> {
    const root = await this.rootOf(shopId);
    const limit = root ? (await this.limitsOf(root)).showcaseFeatured : DEFAULT_LIMITS.showcaseFeatured;
    const [{ n }]: { n: string }[] = await this.dataSource.query(
      `SELECT COUNT(*) AS n FROM ${SHOWCASE_FEATURED_SQL.table} t WHERE t.shop_id = $1 AND ${SHOWCASE_FEATURED_SQL.where}`,
      [shopId],
    );
    const used = Number(n);
    return { limit, used, remaining: limit === null ? null : Math.max(0, limit - used) };
  }

  /** İşlemi yapan kullanıcı sistem sahibi mi? (muaf) Bağlamda kullanıcı yoksa (görev/sistem) değil. */
  private async actorIsOwner(q: Q, actorId?: string): Promise<boolean> {
    const userId = actorId ?? ShopContext.current()?.userId;
    if (!userId || !ShopContext.isUuid(userId)) return false;
    const rows: { role: string }[] = await q.query(`SELECT role FROM users WHERE id = $1`, [userId]);
    return rows[0]?.role === 'owner';
  }

  /**
   * Kullanıcının üyesi olduğu (girebildiği) işletmeler ve her birinin cihaz durumu. Kapalı/askıdaki/onay
   * bekleyen işletme sayılmaz: orada çalışamayan kişi başka işletmesine girerken onun yüzünden engellenmesin.
   */
  async deviceGroups(userId: string, q: Q = this.dataSource): Promise<DeviceGroup[]> {
    const roots: { root_id: string; is_admin: boolean }[] = await q.query(
      `SELECT COALESCE(s.parent_shop_id, s.id) AS root_id, bool_or(m.is_admin) AS is_admin
         FROM shop_members m JOIN shops s ON s.id = m.shop_id
        WHERE m.user_id = $1 AND s.deleted_at IS NULL AND s.is_active AND s.status = 'active'
        GROUP BY 1 ORDER BY 1`,
      [userId],
    );
    const out: DeviceGroup[] = [];
    for (const r of roots) {
      const root = await this.rootOf(r.root_id, q);
      if (!root) continue;
      const [limits, usage] = await Promise.all([this.limitsOf(root, q), this.usageOf(root.id, ['devices'], q)]);
      out.push({ rootId: root.id, rootName: root.name, limit: limits.devices, used: usage.devices, isAdmin: r.is_admin });
    }
    return out;
  }

  /** Grubun kullanıcı kimlikleri (oturum listesi / iptal yetkisi için). */
  async groupUserIds(rootId: string, q: Q = this.dataSource): Promise<string[]> {
    const rows: { user_id: string }[] = await q.query(
      `SELECT DISTINCT m.user_id FROM shop_members m JOIN shops s ON s.id = m.shop_id WHERE ${GROUP('$1')}`,
      [rootId],
    );
    return rows.map((r) => r.user_id);
  }
}
