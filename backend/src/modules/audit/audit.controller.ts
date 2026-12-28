import { BadRequestException, Controller, Get, Param, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { NoShop } from '../../common/shop/shop-access.decorator';
import { ShopAccessService } from '../shops/shop-access.service';
import { AuditQueryService, AuditViewer } from './audit-query.service';
import { QueryAuditDto } from './audit.dto';

type AuditReq = Request & { user: AuthenticatedUser };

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
  async list(@Req() req: AuditReq, @Query() q: QueryAuditDto) {
    return this.query.list(await this.viewer(req), q);
  }

  /** Bir yıldan eski, arşivlenmiş kayıtların ayları. */
  @NoShop()
  @Get('archives')
  async archives(@Req() req: AuditReq, @Query() q: QueryAuditDto) {
    return this.query.archiveMonths(await this.viewer(req), q.shopId);
  }

  /** Arşivlenmiş bir ayın kayıtları (`YYYY-MM`): satır başına bir JSON, akışla. */
  @NoShop()
  @Get('archives/:month')
  async archive(@Req() req: AuditReq, @Param('month') month: string, @Query() q: QueryAuditDto, @Res() res: Response) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException('Ay YYYY-AA biçiminde olmalı.');
    const viewer = await this.viewer(req);
    let started = false;
    for await (const rows of this.query.archiveRows(viewer, month, q.shopId)) {
      if (!started) res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      started = true;
      const text = rows
        .map((r) => {
          const { created_at, user_name, actor_role, action, entity, entity_id, summary, changes, ip } = r;
          return JSON.stringify({ createdAt: created_at, userName: user_name, actorRole: actor_role, action, entity, entityId: entity_id, summary, changes, ip }) + '\n';
        })
        .join('');
      if (!res.write(text) && !res.destroyed) await new Promise((ok) => res.once('drain', ok).once('close', ok));
      if (res.destroyed) return;
    }
    res.end();
  }

  /** Bakan kişi: sistem sahibi ya da kendi dükkânındaki yetkisiyle işletme çalışanı. */
  private async viewer(req: AuditReq): Promise<AuditViewer> {
    const user = req.user;
    if (user.role === 'owner') return { isOwner: true };
    const header = req.headers['x-shop-id'];
    const requested = (Array.isArray(header) ? header[0] : header)?.trim();
    const shopId = requested || (await this.access.implicitShopId(user));
    const info = await this.access.resolve(user, shopId);
    return { isOwner: false, access: info };
  }
}
