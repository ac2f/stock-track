import { Controller, Get, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { NoShop } from '../../common/shop/shop-access.decorator';
import { ShopAccessService } from '../shops/shop-access.service';
import { AuditQueryService } from './audit-query.service';
import { QueryAuditDto } from './audit.dto';

@ApiTags('audit')
@ApiBearerAuth()
@Controller({ path: 'audit-logs', version: '1' })
export class AuditController {
  constructor(
    private readonly query: AuditQueryService,
    private readonly access: ShopAccessService,
  ) {}

  /** Hareket geçmişi: işletme yöneticisi kendi dükkânını, sistem sahibi tümünü (filtreli) görür. */
  @NoShop()
  @Get()
  async list(@Req() req: Request & { user: AuthenticatedUser }, @Query() q: QueryAuditDto) {
    const user = req.user;
    if (user.role === 'owner') return this.query.list({ isOwner: true }, q);
    const header = req.headers['x-shop-id'];
    const requested = (Array.isArray(header) ? header[0] : header)?.trim();
    const shopId = requested || (await this.access.implicitShopId(user));
    const info = await this.access.resolve(user, shopId);
    return this.query.list({ isOwner: false, access: info }, q);
  }
}
