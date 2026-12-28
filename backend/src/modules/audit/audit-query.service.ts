import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { filterFrom, filterTo } from '../../common/utils/tr-day.util';
import { buildPaginatedResult } from '../../common/dto/paginated-result';
import type { ShopAccessInfo } from '../shops/shop-access.service';
import { ArchivedRow, unpackRows } from './audit-archive';
import { AuditLog } from './audit-log.entity';
import { QueryAuditDto } from './audit.dto';

export interface AuditViewer {
  isOwner: boolean;
  /** İşletme yöneticisinin dükkânı. */
  access?: Pick<ShopAccessInfo, 'shopId' | 'isAdmin'> | null;
}

/**
 * Oturum açma bir işletmeye bağlı yazılmaz (kişi birden çok işletmede olabilir). İşletme, kendi ekibindekilerin
 * girişlerini görür; kişi ekibe katılmadan önceki girişleri görünmez.
 */
const STAFF_LOGIN = `(a.shop_id IS NULL AND a.entity = 'auth' AND a.action = 'login' AND EXISTS (
  SELECT 1 FROM shop_members sm WHERE sm.shop_id = :shopId AND sm.user_id = a.user_id AND sm.created_at <= a.created_at))`;

/** Denetim kaydı okuma: işletme yöneticisi yalnız kendi dükkânını, sistem sahibi hepsini görür. */
@Injectable()
export class AuditQueryService {
  constructor(@InjectRepository(AuditLog) private readonly repo: Repository<AuditLog>) {}

  /** Bakanın görebileceği dükkân; sistem sahibinde istenen dükkân, yoksa hepsi (undefined). */
  private shopOf(viewer: AuditViewer, requested?: string): string | undefined {
    if (viewer.isOwner) return requested;
    if (!viewer.access?.isAdmin) throw new ForbiddenException('Hareket geçmişini yalnız işletme yöneticisi görür.');
    return viewer.access.shopId;
  }

  /** Arşivdeki aylar (yeniden eskiye) ve kayıt sayıları. */
  async archiveMonths(viewer: AuditViewer, shopId?: string): Promise<{ month: string; rows: number }[]> {
    const shop = this.shopOf(viewer, shopId) ?? null;
    return this.repo.query(
      `SELECT to_char(day, 'YYYY-MM') AS month, SUM(row_count)::int AS rows FROM audit_archives
        WHERE ($1::uuid IS NULL OR shop_id = $1) GROUP BY 1 ORDER BY 1 DESC`,
      [shop],
    );
  }

  /** Bir ayın arşivlenmiş kayıtları, eskiden yeniye, gün gün (bellekte ayın tamamı tutulmaz). */
  async *archiveRows(viewer: AuditViewer, month: string, shopId?: string): AsyncGenerator<ArchivedRow[]> {
    const shop = this.shopOf(viewer, shopId) ?? null;
    const chunks: { id: string }[] = await this.repo.query(
      `SELECT id FROM audit_archives
        WHERE ($1::uuid IS NULL OR shop_id = $1) AND day >= $2::date AND day < $2::date + interval '1 month' ORDER BY day, shop_id, id`,
      [shop, `${month}-01`],
    );
    for (const { id } of chunks) {
      const [c]: { data: Buffer }[] = await this.repo.query(`SELECT data FROM audit_archives WHERE id = $1`, [id]);
      if (c) yield await unpackRows(c.data);
    }
  }

  async list(viewer: AuditViewer, q: QueryAuditDto) {
    const shopId = this.shopOf(viewer, q.shopId);
    const page = q.page ?? 1;
    const limit = q.limit ?? 50;
    const qb = this.repo.createQueryBuilder('a');
    if (shopId) qb.andWhere(`(a.shop_id = :shopId OR ${STAFF_LOGIN})`, { shopId });
    if (q.entity) qb.andWhere('a.entity = :entity', { entity: q.entity });
    if (q.entityId) qb.andWhere('a.entity_id = :entityId', { entityId: q.entityId });
    if (q.userId) qb.andWhere('a.user_id = :userId', { userId: q.userId });
    if (q.action) qb.andWhere('a.action = :action', { action: q.action });
    if (q.from) qb.andWhere('a.created_at >= :from', { from: filterFrom(q.from) });
    if (q.to) qb.andWhere('a.created_at <= :to', { to: filterTo(q.to) });
    const [items, total] = await qb
      .orderBy('a.created_at', 'DESC')
      .addOrderBy('a.id', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    return buildPaginatedResult(items, total, page, limit);
  }
}
