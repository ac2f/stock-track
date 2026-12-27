import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { filterFrom, filterTo } from '../../common/utils/tr-day.util';
import { buildPaginatedResult } from '../../common/dto/paginated-result';
import type { ShopAccessInfo } from '../shops/shop-access.service';
import { AuditLog } from './audit-log.entity';
import { QueryAuditDto } from './audit.dto';

export interface AuditViewer {
  isOwner: boolean;
  /** İşletme yöneticisinin dükkânı. */
  access?: Pick<ShopAccessInfo, 'shopId' | 'isAdmin'> | null;
}

/** Denetim kaydı okuma: işletme yöneticisi yalnız kendi dükkânını, sistem sahibi hepsini görür. */
@Injectable()
export class AuditQueryService {
  constructor(@InjectRepository(AuditLog) private readonly repo: Repository<AuditLog>) {}

  async list(viewer: AuditViewer, q: QueryAuditDto) {
    let shopId: string | undefined;
    if (viewer.isOwner) {
      shopId = q.shopId;
    } else {
      if (!viewer.access?.isAdmin) throw new ForbiddenException('Hareket geçmişini yalnız işletme yöneticisi görür.');
      shopId = viewer.access.shopId;
    }
    const page = q.page ?? 1;
    const limit = q.limit ?? 50;
    const qb = this.repo.createQueryBuilder('a');
    if (shopId) qb.andWhere('a.shop_id = :shopId', { shopId });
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
