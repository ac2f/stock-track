import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import {
  branchUsage,
  canAdd,
  LimitKey,
  limitReachedMessage,
  LimitSummary,
  Limits,
  resolveLimits,
  summarize,
  Usage,
} from '../../common/licensing/limits';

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
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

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
    const rows: { max_branches: number | null; max_employees: number | null; max_devices: number | null }[] =
      await q.query(`SELECT max_branches, max_employees, max_devices FROM plans WHERE key = $1 AND deleted_at IS NULL`, [
        root.plan,
      ]);
    const p = rows[0];
    return resolveLimits(
      p ? { branches: p.max_branches, employees: p.max_employees, devices: p.max_devices } : null,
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

  async usage(rootId: string, q: Q = this.dataSource): Promise<Usage> {
    const [b, e, d]: { n: string }[][] = await Promise.all([
      q.query(
        `SELECT COUNT(*) AS n FROM shops WHERE parent_shop_id = $1 AND deleted_at IS NULL AND is_active`,
        [rootId],
      ),
      q.query(
        `SELECT COUNT(DISTINCT m.user_id) AS n
           FROM shop_members m JOIN shops s ON s.id = m.shop_id JOIN users u ON u.id = m.user_id
          WHERE ${GROUP('$1')} AND u.deleted_at IS NULL AND u.is_active AND u.role <> 'owner'
            AND m.user_id IS DISTINCT FROM (
              SELECT m2.user_id FROM shop_members m2 JOIN users u2 ON u2.id = m2.user_id
               WHERE m2.shop_id = $1 AND m2.is_admin AND u2.deleted_at IS NULL AND u2.role <> 'owner'
               ORDER BY m2.created_at, m2.id LIMIT 1)`,
        [rootId],
      ),
      q.query(
        `SELECT COUNT(*) AS n FROM user_sessions us JOIN users u ON u.id = us.user_id
          WHERE ${LIVE_SESSION_SQL} AND u.role <> 'owner'
            AND us.user_id IN (SELECT m.user_id FROM shop_members m JOIN shops s ON s.id = m.shop_id WHERE ${GROUP('$1')})`,
        [rootId],
      ),
    ]);
    return { branches: branchUsage(Number(b[0].n)), employees: Number(e[0].n), devices: Number(d[0].n) };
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
    const [limits, usage] = await Promise.all([this.limitsOf(root, m), this.usage(root.id, m)]);
    if (!canAdd(limits.employees, usage.employees)) {
      throw new LimitReachedException('employees', limits.employees!, usage.employees);
    }
  }

  /** İşlem içinde, ana dükkân KİLİTLİYKEN: bir şube daha açılabilir mi? Açılamazsa 409. */
  async assertBranchSlot(m: EntityManager, rootId: string): Promise<void> {
    const root = await this.rootOf(rootId, m);
    if (!root) return;
    const [limits, usage] = await Promise.all([this.limitsOf(root, m), this.usage(root.id, m)]);
    if (!canAdd(limits.branches, usage.branches)) {
      throw new LimitReachedException('branches', limits.branches!, usage.branches);
    }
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
      const [limits, usage] = await Promise.all([this.limitsOf(root, q), this.usage(root.id, q)]);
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
