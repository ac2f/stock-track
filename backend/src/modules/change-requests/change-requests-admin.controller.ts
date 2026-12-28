import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/user-role.enum';
import { NoShop } from '../../common/shop/shop-access.decorator';
import { PrimaryOnly } from '../sync/sync.decorators';
import { ChangeRequestsService } from './change-requests.service';
import { ApproveChangeRequestDto, QueryChangeRequestsDto, RejectChangeRequestDto } from './dto/change-request.dto';

/**
 * Platform › Onay bekleyenler (yalnız sistem sahibi, yalnız merkezde): bütün işletmelerin
 * değişiklik talepleri, fark görünümü, onay (değişiklik o anda uygulanır) ve ret (not zorunlu).
 */
@ApiTags('platform')
@ApiBearerAuth()
@NoShop()
@PrimaryOnly()
@Roles(UserRole.OWNER)
@Controller({ path: 'platform/change-requests', version: '1' })
export class ChangeRequestsAdminController {
  constructor(private readonly requests: ChangeRequestsService) {}

  @Get()
  list(@Query() q: QueryChangeRequestsDto) {
    return this.requests.listAll(q);
  }

  /** Bekleyen sayısı (sekme rozeti) ve türe göre dağılımı. */
  @Get('summary')
  summary() {
    return this.requests.pendingSummary();
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.requests.getForOwner(id);
  }

  @Get(':id/attachment')
  async attachment(@Param('id', ParseUUIDPipe) id: string) {
    const a = await this.requests.attachment(id);
    return { dataUrl: a ? `data:${a.contentType};base64,${a.data.toString('base64')}` : null };
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApproveChangeRequestDto,
  ) {
    return this.requests.approve(id, { id: user.id, name: user.fullName ?? '' }, { note: dto.note, force: dto.force, seenUpdatedAt: dto.seenUpdatedAt });
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectChangeRequestDto,
  ) {
    return this.requests.reject(id, { id: user.id, name: user.fullName ?? '' }, dto.note);
  }
}
