import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RateLimit } from '../../common/cache/rate-limit';
import { CustomerAccountOnly } from '../../common/decorators/account-kind.decorator';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { NoShop } from '../../common/shop/shop-access.decorator';
import { PrimaryOnly } from '../sync/sync.decorators';
import { ReportReviewDto, ReviewDto } from './dto/showcase.dto';
import { ReviewsService } from './reviews.service';
import { SlugPipe } from './showcase-http';

const REVIEW_LIMIT = { name: 'review-write', by: 'user' as const, limit: 20, windowSeconds: 3600, message: 'Çok sık yorum işlemi yapıldı. Bir saat sonra tekrar deneyin.' };

/**
 * Müşteri hesabının yorum uçları: YALNIZ müşteri hesabı (AccountKindGuard) ve yalnız merkezde. Yazar kimliği jetondan
 * gelir; müşteri paneli dışında erişebildiği tek yazma yüzeyi budur (account-kind.guard.spec taramasında listelidir).
 */
@ApiTags('customer-reviews')
@ApiBearerAuth()
@CustomerAccountOnly()
@NoShop()
@PrimaryOnly()
@Controller({ path: 'customer-reviews', version: '1' })
export class CustomerReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get('shops/:slug/mine')
  mine(@CurrentUser() u: AuthenticatedUser, @Param('slug', SlugPipe) slug: string) {
    return this.reviews.mine({ kind: 'account', userId: u.id }, slug);
  }

  @RateLimit(REVIEW_LIMIT)
  @Put('shops/:slug')
  write(@CurrentUser() u: AuthenticatedUser, @Param('slug', SlugPipe) slug: string, @Body() dto: ReviewDto) {
    return this.reviews.submit({ kind: 'account', userId: u.id }, slug, dto);
  }

  @RateLimit(REVIEW_LIMIT)
  @Delete('shops/:slug')
  @HttpCode(204)
  async remove(@CurrentUser() u: AuthenticatedUser, @Param('slug', SlugPipe) slug: string) {
    await this.reviews.removeMine({ kind: 'account', userId: u.id }, slug);
  }

  @RateLimit(REVIEW_LIMIT)
  @Post(':id/report')
  @HttpCode(200)
  report(@CurrentUser() u: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReportReviewDto) {
    return this.reviews.report({ kind: 'account', userId: u.id }, id, dto);
  }
}
