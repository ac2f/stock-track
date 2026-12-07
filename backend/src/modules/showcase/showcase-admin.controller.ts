import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Res, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/user-role.enum';
import { NoShop } from '../../common/shop/shop-access.decorator';
import { PrimaryOnly } from '../sync/sync.decorators';
import { ModerationNoteDto, QueryAdminReviewsDto } from './dto/showcase.dto';
import { ShowcaseAdminService } from './showcase-admin.service';
import { imageHeaders } from './showcase-http';

/** Vitrin moderasyonu (yalnız sistem sahibi): yorum şikâyet kuyruğu, öne çıkarılanlar, profil yayından kaldırma. */
@ApiTags('platform-showcase')
@ApiBearerAuth()
@NoShop()
@PrimaryOnly()
@Roles(UserRole.OWNER)
@Controller({ path: 'platform/showcase', version: '1' })
export class ShowcaseAdminController {
  constructor(private readonly svc: ShowcaseAdminService) {}

  @Get('stats')
  stats() {
    return this.svc.stats();
  }

  @Get('reviews')
  reviews(@Query() q: QueryAdminReviewsDto) {
    return this.svc.reviews(q);
  }

  @Post('reviews/:id/hide')
  @HttpCode(200)
  hide(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthenticatedUser, @Body() dto: ModerationNoteDto) {
    return this.svc.hideReview(id, dto.note ?? null, u.id);
  }

  @Post('reviews/:id/unhide')
  @HttpCode(200)
  unhide(@Param('id', ParseUUIDPipe) id: string) {
    return this.svc.unhideReview(id);
  }

  @Post('reviews/:id/dismiss')
  @HttpCode(200)
  dismiss(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthenticatedUser) {
    return this.svc.dismissReports(id, u.id);
  }

  @Get('featured')
  featured() {
    return this.svc.featured();
  }

  @Delete('featured/:id')
  @HttpCode(200)
  removeFeatured(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ModerationNoteDto) {
    return this.svc.removeFeatured(id, dto?.note ?? null);
  }

  @Get('profiles')
  profiles(@Query() q: PaginationDto) {
    return this.svc.profiles(q);
  }

  @Post('profiles/:shopId/hide')
  @HttpCode(200)
  hideProfile(@Param('shopId', ParseUUIDPipe) shopId: string, @Body() dto: ModerationNoteDto) {
    return this.svc.hideProfile(shopId, dto.note ?? null);
  }

  @Post('profiles/:shopId/unhide')
  @HttpCode(200)
  unhideProfile(@Param('shopId', ParseUUIDPipe) shopId: string) {
    return this.svc.unhideProfile(shopId);
  }

  @Get('profiles/:shopId/photos')
  photos(@Param('shopId', ParseUUIDPipe) shopId: string) {
    return this.svc.photosOf(shopId);
  }

  @Get('photos/:id')
  async photo(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const f = await this.svc.photo(id);
    res.set(imageHeaders(f.mime, 0));
    return new StreamableFile(f.data);
  }

  @Delete('photos/:id')
  @HttpCode(200)
  removePhoto(@Param('id', ParseUUIDPipe) id: string) {
    return this.svc.removePhoto(id);
  }
}
