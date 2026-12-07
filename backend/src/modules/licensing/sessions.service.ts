import { ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { CacheGroup, GLOBAL_SCOPE } from '../../common/cache/cache.groups';
import { CacheService } from '../../common/cache/cache.service';
import { UserRole } from '../../common/enums/user-role.enum';
import type { JwtConfig, SyncConfig } from '../../config/configuration';
import { DeviceGroup, LimitsService, LIVE_SESSION_SQL } from './limits.service';
import { UserSession } from './entities/user-session.entity';

export interface SessionMeta {
  ip?: string;
  userAgent?: string;
}

/** Girişte sınır dolunca seçilen eylem (parola doğrulandıktan SONRA uygulanır). */
export interface SessionRevokeRequest {
  /** Kendi diğer bütün oturumlarını kapat. */
  revokeOwnOthers?: boolean;
  /** Bu oturumları kapat: kendi oturumları ya da yöneticisi olduğu işletmedeki kişilerin oturumları. */
  revokeSessionIds?: string[];
}

export interface SessionView {
  id: string;
  userId: string;
  fullName: string;
  deviceLabel: string;
  ip: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  /** İsteği yapan oturum mu? */
  current: boolean;
}

/** Cihaz limiti dolu: 409 + hangi işletmede dolduğu ve kapatılabilecek oturumlar. */
export class DeviceLimitException extends HttpException {
  constructor(message: string, details: { groups: DeviceGroup[]; sessions: SessionView[] }) {
    super({ message, code: 'DEVICE_LIMIT', details }, HttpStatus.CONFLICT);
  }
}

/** Kullanıcı tarayıcısından okunur bir cihaz adı ("Chrome · Windows"). */
export function deviceLabel(userAgent: string | undefined): string {
  const ua = userAgent ?? '';
  if (!ua) return 'Bilinmeyen cihaz';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/.test(ua)
      ? 'Opera'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : /curl|node|axios|python|okhttp/i.test(ua)
              ? 'Uygulama'
              : 'Tarayıcı';
  const os = /Android/.test(ua)
    ? 'Android'
    : /iPhone|iPad|iOS/.test(ua)
      ? 'iOS'
      : /Windows/.test(ua)
        ? 'Windows'
        : /Mac OS X|Macintosh/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : '';
  return os ? `${browser} · ${os}` : browser;
}

/** "7d", "15m", "3600" → milisaniye (jsonwebtoken'ın expiresIn biçimleri). */
export function durationMs(value: string): number {
  const m = /^\s*(\d+)\s*(ms|s|m|h|d|w|y)?\s*$/i.exec(value ?? '');
  if (!m) return 7 * 86_400_000;
  const n = Number(m[1]);
  const unit = (m[2] ?? 's').toLowerCase();
  const mult: Record<string, number> = { ms: 1, s: 1e3, m: 6e4, h: 36e5, d: 864e5, w: 6048e5, y: 31_557_600_000 };
  return n * mult[unit];
}

const SESSION_CACHE_SECONDS = 30;

/**
 * Oturum (cihaz) kayıtları: giriş açar, yenileme uzatır, çıkış / yönetici / sistem sahibi kapatır.
 * Cihaz limiti girişte, kullanıcının bağlı olduğu HER işletme için ayrı denetlenir (sistem sahibi ve yerel
 * sunucu muaf). Yarışta limit aşılmasın diye işletmelerin ana dükkân satırları kimlik sırasıyla kilitlenir.
 */
@Injectable()
export class SessionsService {
  private readonly refreshMs: number;
  private readonly replica: boolean;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly limits: LimitsService,
    private readonly cache: CacheService,
    config: ConfigService,
  ) {
    this.refreshMs = durationMs(config.get<JwtConfig>('jwt')?.refreshExpiresIn ?? '7d');
    this.replica = config.get<SyncConfig>('sync')?.role === 'replica';
  }

  /** İptal sonrası önbellekteki "açık" yanıtlar silinir: iptal bir sonraki istekte geçerli olur. */
  private async bust(): Promise<void> {
    await this.cache.invalidate(GLOBAL_SCOPE, CacheGroup.SESSIONS);
  }

  /**
   * Yeni oturum açar. Sınır doluysa ve istekte kapatma seçimi varsa önce onları kapatır, sonra yeniden sayar;
   * hâlâ doluysa DeviceLimitException. Parola doğrulandıktan sonra çağrılır.
   */
  async open(
    user: { id: string; role: string },
    meta: SessionMeta,
    request: SessionRevokeRequest = {},
  ): Promise<UserSession> {
    const enforce = user.role !== UserRole.OWNER && !this.replica;
    const session = await this.dataSource.transaction(async (m) => {
      if (enforce) await this.enforce(m, user.id, request);
      const repo = m.getRepository(UserSession);
      const now = new Date();
      return repo.save(
        repo.create({
          userId: user.id,
          deviceLabel: deviceLabel(meta.userAgent),
          userAgent: (meta.userAgent ?? '').slice(0, 300),
          ip: (meta.ip ?? '').slice(0, 64),
          issuedAt: now,
          expiresAt: new Date(now.getTime() + this.refreshMs),
        }),
      );
    });
    // Girişte kapatılan oturumlar varsa onların önbellek kaydı da silinir.
    if (request.revokeOwnOthers || request.revokeSessionIds?.length) await this.bust();
    return session;
  }

  private async enforce(m: EntityManager, userId: string, request: SessionRevokeRequest): Promise<void> {
    const initial = await this.limits.deviceGroups(userId, m);
    if (!initial.length) return;
    // Kilit sırası sabit (kimliğe göre): iki işletmeye birden üye kullanıcıların girişleri kilitlenmesin.
    for (const g of [...initial].sort((a, b) => a.rootId.localeCompare(b.rootId))) await this.limits.lockRoot(m, g.rootId);

    let groups = await this.limits.deviceGroups(userId, m);
    const full = () => groups.filter((g) => g.limit !== null && g.used + 1 > g.limit);
    if (full().length && (request.revokeOwnOthers || request.revokeSessionIds?.length)) {
      // Yetki, hiçbir şey kapatılmadan önce denetlenir (yarım kalan kapatma olmasın).
      const allowed = request.revokeSessionIds?.length ? await this.revocableBy(m, userId, groups) : new Set<string>();
      const ids = (request.revokeSessionIds ?? []).filter((id) => allowed.has(id));
      if (ids.length !== (request.revokeSessionIds ?? []).length) {
        throw new ForbiddenException('Seçilen oturumlardan bazılarını kapatma yetkiniz yok.');
      }
      if (request.revokeOwnOthers) {
        await m.query(
          `UPDATE user_sessions SET revoked_at = now(), revoked_reason = 'self', updated_at = now()
            WHERE user_id = $1 AND revoked_at IS NULL`,
          [userId],
        );
      }
      if (ids.length) {
        await m.query(
          `UPDATE user_sessions SET revoked_at = now(), updated_at = now(),
                  revoked_reason = CASE WHEN user_id = $2 THEN 'self' ELSE 'limit' END, revoked_by = $2
            WHERE id = ANY($1::uuid[]) AND revoked_at IS NULL`,
          [ids, userId],
        );
      }
      groups = await this.limits.deviceGroups(userId, m);
    }
    const blocked = full();
    if (!blocked.length) return;
    const names = blocked.map((g) => `${g.rootName} (${g.used}/${g.limit})`).join(', ');
    const canManage = blocked.every((g) => g.isAdmin);
    throw new DeviceLimitException(
      `Aynı anda açık cihaz limiti dolu: ${names}. ` +
        (canManage
          ? 'Giriş yapmak için aşağıdan başka bir cihazın oturumunu kapatın.'
          : 'Kendi diğer cihazlarınızın oturumunu kapatabilir ya da işletme yöneticinizden bir cihazı kapatmasını isteyebilirsiniz.'),
      { groups: blocked, sessions: await this.listLoginChoices(m, userId, blocked) },
    );
  }

  /** Girişte kapatılabilecek oturumlar: kendi oturumları + yöneticisi olduğu dolu işletmelerin oturumları. */
  private async listLoginChoices(m: EntityManager, userId: string, groups: DeviceGroup[]): Promise<SessionView[]> {
    const ids = new Set<string>([userId]);
    for (const g of groups.filter((x) => x.isAdmin)) {
      for (const id of await this.limits.groupUserIds(g.rootId, m)) ids.add(id);
    }
    return this.listLive([...ids], null, m);
  }

  /** Bu kullanıcının girişte kapatabileceği oturum kimlikleri. */
  private async revocableBy(m: EntityManager, userId: string, groups: DeviceGroup[]): Promise<Set<string>> {
    const sessions = await this.listLoginChoices(m, userId, groups);
    return new Set(sessions.map((s) => s.id));
  }

  /**
   * Yenilemede: oturum hâlâ geçerli mi? Geçerliyse son görülme ve bitiş uzar. (Önbelleksiz: iptal edilmiş
   * oturum bir an bile yenilenmesin.)
   */
  async touch(sessionId: string, userId: string): Promise<boolean> {
    const rows: unknown[] = await this.dataSource.query(
      `UPDATE user_sessions SET issued_at = now(), expires_at = $3, updated_at = now()
        WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL AND deleted_at IS NULL AND expires_at > now()
        RETURNING id`,
      [sessionId, userId, new Date(Date.now() + this.refreshMs)],
    );
    return (Array.isArray(rows[0]) ? (rows[0] as unknown[]) : rows).length > 0;
  }

  /**
   * Access token doğrulamasında: oturum iptal edilmemiş mi? Kısa önbellekli (30 sn); oturum kaydına yazılınca
   * ('sessions' grubu) önbellek silinir, yani iptal bir sonraki istekte geçerli olur.
   */
  async isLive(sessionId: string, userId: string): Promise<boolean> {
    if (!/^[0-9a-f-]{36}$/i.test(sessionId)) return false;
    return this.cache.wrap(GLOBAL_SCOPE, CacheGroup.SESSIONS, `live:${sessionId}`, SESSION_CACHE_SECONDS, async () => {
      const rows: unknown[] = await this.dataSource.query(
        `SELECT 1 FROM user_sessions WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL AND deleted_at IS NULL
            AND expires_at > now()`,
        [sessionId, userId],
      );
      return rows.length > 0;
    });
  }

  /** Çıkış: oturum kapanır (yenileme belgesi artık geçmez). */
  async revokeOwn(sessionId: string, userId: string, reason = 'self'): Promise<boolean> {
    const rows: unknown[] = await this.dataSource.query(
      `UPDATE user_sessions SET revoked_at = now(), revoked_reason = $3, updated_at = now()
        WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL RETURNING id`,
      [sessionId, userId, reason],
    );
    await this.bust();
    return (Array.isArray(rows[0]) ? (rows[0] as unknown[]) : rows).length > 0;
  }

  /**
   * Kendi diğer oturumları (bu cihaz hariç; `keepSessionId` null ise hepsi). Kapatılan sayı.
   * `reason`: 'self' (varsayılan) ya da 'password' (şifre sıfırlandı/değişti).
   */
  async revokeOwnOthers(userId: string, keepSessionId: string | null, reason: 'self' | 'password' = 'self'): Promise<number> {
    const rows: unknown[] = await this.dataSource.query(
      `UPDATE user_sessions SET revoked_at = now(), revoked_reason = $3, updated_at = now()
        WHERE user_id = $1 AND revoked_at IS NULL AND ($2::uuid IS NULL OR id <> $2::uuid) RETURNING id`,
      [userId, keepSessionId, reason],
    );
    await this.bust();
    return (Array.isArray(rows[0]) ? (rows[0] as unknown[]) : rows).length;
  }

  /** Kullanıcının açık oturumları (Cihazlarım). */
  listMine(userId: string, currentSessionId: string | null): Promise<SessionView[]> {
    return this.listLive([userId], currentSessionId);
  }

  /** Bir işletmenin (ana dükkân + şubeler) bütün açık oturumları: yönetici ve sistem sahibi görür. */
  async listGroup(rootId: string, currentSessionId: string | null): Promise<SessionView[]> {
    return this.listLive(await this.limits.groupUserIds(rootId), currentSessionId);
  }

  /** İşletmedeki bir oturumu kapatır (yönetici / sistem sahibi). Oturum o işletmenin kişisinin olmalı. */
  async revokeInGroup(rootId: string, sessionId: string, byUserId: string, reason: 'admin' | 'owner'): Promise<void> {
    const users = await this.limits.groupUserIds(rootId);
    const rows: unknown[] = await this.dataSource.query(
      `UPDATE user_sessions SET revoked_at = now(), revoked_reason = $3, revoked_by = $4, updated_at = now()
        WHERE id = $1 AND user_id = ANY($2::uuid[]) AND revoked_at IS NULL RETURNING id`,
      [sessionId, users, reason, byUserId],
    );
    await this.bust();
    if (!(Array.isArray(rows[0]) ? (rows[0] as unknown[]) : rows).length) {
      throw new NotFoundException('Oturum bulunamadı ya da zaten kapalı.');
    }
  }

  /** İşletmenin bütün oturumları (sistem sahibi; ör. hesap el değiştirdi). `exceptSessionId` korunur. */
  async revokeGroup(rootId: string, byUserId: string, exceptSessionId: string | null): Promise<number> {
    const users = await this.limits.groupUserIds(rootId);
    if (!users.length) return 0;
    const rows: unknown[] = await this.dataSource.query(
      `UPDATE user_sessions SET revoked_at = now(), revoked_reason = 'owner', revoked_by = $2, updated_at = now()
        WHERE user_id = ANY($1::uuid[]) AND revoked_at IS NULL AND ($3::uuid IS NULL OR id <> $3::uuid) RETURNING id`,
      [users, byUserId, exceptSessionId],
    );
    await this.bust();
    return (Array.isArray(rows[0]) ? (rows[0] as unknown[]) : rows).length;
  }

  private async listLive(userIds: string[], currentSessionId: string | null, q: Pick<DataSource, 'query'> | EntityManager = this.dataSource): Promise<SessionView[]> {
    if (!userIds.length) return [];
    const rows: {
      id: string;
      user_id: string;
      full_name: string;
      device_label: string;
      ip: string;
      created_at: Date;
      issued_at: Date;
      expires_at: Date;
    }[] = await q.query(
      `SELECT us.id, us.user_id, u.full_name, us.device_label, us.ip, us.created_at, us.issued_at, us.expires_at
         FROM user_sessions us JOIN users u ON u.id = us.user_id
        WHERE us.user_id = ANY($1::uuid[]) AND ${LIVE_SESSION_SQL}
        ORDER BY us.issued_at DESC LIMIT 500`,
      [userIds],
    );
    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      fullName: r.full_name,
      deviceLabel: r.device_label,
      ip: r.ip,
      createdAt: new Date(r.created_at).toISOString(),
      lastSeenAt: new Date(r.issued_at).toISOString(),
      expiresAt: new Date(r.expires_at).toISOString(),
      current: r.id === currentSessionId,
    }));
  }
}
