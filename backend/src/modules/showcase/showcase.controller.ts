import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { RateLimit } from '../../common/cache/rate-limit';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { CurrentShop } from '../../common/decorators/current-shop.decorator';
import { AnyShopMember } from '../../common/shop/shop-access.decorator';
import { ShopAccessInfo } from '../shops/shop-access.service';
import { PrimaryOnly } from '../sync/sync.decorators';
import { FeaturedDto, PageDto, ReplyDto, ReportReviewDto, ReviewDto, UpdateShowcaseProfileDto } from './dto/showcase.dto';
import { ReviewActor, ReviewsService } from './reviews.service';
import { imageHeaders, SlugPipe } from './showcase-http';
import { ShowcaseService } from './showcase.service';
import { FEATURED_IMAGE_MAX_BYTES, PHOTO_MAX_BYTES } from './showcase.util';

/** Multer'ın bellekteki dosyası (yalnız kullanılan alanlar). */
type UploadedImage = { buffer?: Buffer; originalname?: string; size?: number };

const WRITE_LIMIT = { name: 'showcase-write', by: 'user' as const, limit: 60, windowSeconds: 60, message: 'Çok sık işlem yapıldı. Bir dakika sonra tekrar deneyin.' };
const REVIEW_LIMIT = { name: 'review-write', by: 'user' as const, limit: 20, windowSeconds: 3600, message: 'Çok sık yorum işlemi yapıldı. Bir saat sonra tekrar deneyin.' };

/**
 * İşletmenin kendi vitrin yönetimi ("Profil ve vitrin"). Hepsi YALNIZ işletme yöneticisine (dükkân yöneticisi ya da
 * sistem sahibi) açıktır: dükkân üyeliği (AnyShopMember) yetmez, çalışanlar 403 alır. Kimlik dükkân bağlamından
 * (X-Shop-Id → ShopAccessGuard) gelir; gövde/yoldaki kimlik başka dükkâna yönlendirmez, hizmet her sorguda `shop_id`'yi
 * bağlar. Yalnız merkezde çalışır.
 */
@ApiTags('showcase')
@ApiBearerAuth()
@AnyShopMember()
@PrimaryOnly()
@Controller({ path: 'showcase', version: '1' })
export class ShowcaseController {
  constructor(
    private readonly svc: ShowcaseService,
    private readonly reviews: ReviewsService,
  ) {}

  private admin(shop: ShopAccessInfo): void {
    if (!(shop.isAdmin || shop.isOwner)) throw new ForbiddenException('Profil ve vitrin ayarlarını yalnız işletme yöneticisi yönetebilir.');
  }

  private actor(shop: ShopAccessInfo, user: AuthenticatedUser): ReviewActor {
    return { kind: 'shop', userId: user.id, shopId: shop.shopId, isAdmin: shop.isAdmin, isOwner: shop.isOwner };
  }

  // ── Profil ──

  @Get('profile')
  profile(@CurrentShop() shop: ShopAccessInfo) {
    this.admin(shop);
    return this.svc.view(shop.shopId);
  }

  @RateLimit(WRITE_LIMIT)
  @Patch('profile')
  updateProfile(@CurrentShop() shop: ShopAccessInfo, @Body() dto: UpdateShowcaseProfileDto) {
    this.admin(shop);
    return this.svc.updateProfile(shop.shopId, dto);
  }

  // ── Fotoğraflar ──

  @RateLimit(WRITE_LIMIT)
  @Post('photos')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: PHOTO_MAX_BYTES + 1, files: 1 } }))
  addPhoto(@CurrentShop() shop: ShopAccessInfo, @UploadedFile() file: UploadedImage | undefined) {
    this.admin(shop);
    if (!file) throw new BadRequestException('Fotoğraf dosyası (file) gerekli.');
    return this.svc.addPhoto(shop.shopId, file);
  }

  @Get('photos/:id')
  async photo(@CurrentShop() shop: ShopAccessInfo, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    this.admin(shop);
    const f = await this.svc.photoOf(shop.shopId, id);
    res.set(imageHeaders(f.mime, 0));
    return new StreamableFile(f.data);
  }

  @RateLimit(WRITE_LIMIT)
  @Delete('photos/:id')
  @HttpCode(204)
  async removePhoto(@CurrentShop() shop: ShopAccessInfo, @Param('id', ParseUUIDPipe) id: string) {
    this.admin(shop);
    await this.svc.removePhoto(shop.shopId, id);
  }

  // ── Öne çıkarma ──

  @Get('featured')
  async featured(@CurrentShop() shop: ShopAccessInfo) {
    this.admin(shop);
    const v = await this.svc.view(shop.shopId);
    return { items: v.featured, slots: v.featuredSlots };
  }

  @RateLimit(WRITE_LIMIT)
  @Post('featured')
  createFeatured(@CurrentShop() shop: ShopAccessInfo, @CurrentUser() user: AuthenticatedUser, @Body() dto: FeaturedDto) {
    this.admin(shop);
    return this.svc.createFeatured(shop.shopId, user.id, dto);
  }

  @RateLimit(WRITE_LIMIT)
  @Patch('featured/:id')
  updateFeatured(
    @CurrentShop() shop: ShopAccessInfo,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: Partial<FeaturedDto> & { isActive?: boolean },
  ) {
    this.admin(shop);
    return this.svc.updateFeatured(shop.shopId, id, {
      kind: dto.kind === 'card' || dto.kind === 'profile' ? dto.kind : undefined,
      title: typeof dto.title === 'string' ? dto.title.trim().slice(0, 80) || null : dto.title === null ? null : undefined,
      body: typeof dto.body === 'string' ? dto.body.trim().slice(0, 300) || null : dto.body === null ? null : undefined,
      endsAt: typeof dto.endsAt === 'string' || dto.endsAt === null ? dto.endsAt : undefined,
      isActive: typeof dto.isActive === 'boolean' ? dto.isActive : undefined,
    });
  }

  @RateLimit(WRITE_LIMIT)
  @Delete('featured/:id')
  @HttpCode(204)
  async removeFeatured(@CurrentShop() shop: ShopAccessInfo, @Param('id', ParseUUIDPipe) id: string) {
    this.admin(shop);
    await this.svc.removeFeatured(shop.shopId, id);
  }

  @RateLimit(WRITE_LIMIT)
  @Post('featured/:id/image')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: FEATURED_IMAGE_MAX_BYTES + 1, files: 1 } }))
  async featuredImage(@CurrentShop() shop: ShopAccessInfo, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: UploadedImage | undefined) {
    this.admin(shop);
    if (!file) throw new BadRequestException('Görsel dosyası (file) gerekli.');
    await this.svc.setFeaturedImage(shop.shopId, id, file);
    return { ok: true };
  }

  @RateLimit(WRITE_LIMIT)
  @Delete('featured/:id/image')
  @HttpCode(204)
  async removeFeaturedImage(@CurrentShop() shop: ShopAccessInfo, @Param('id', ParseUUIDPipe) id: string) {
    this.admin(shop);
    await this.svc.removeFeaturedImage(shop.shopId, id);
  }

  // ── Gelen yorumlar ──

  @Get('reviews')
  incoming(@CurrentShop() shop: ShopAccessInfo, @Query() q: PageDto) {
    this.admin(shop);
    return this.svc.incomingReviews(shop.shopId, q);
  }

  @RateLimit(WRITE_LIMIT)
  @Post('reviews/:id/reply')
  @HttpCode(200)
  reply(@CurrentShop() shop: ShopAccessInfo, @CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReplyDto) {
    this.admin(shop);
    return this.svc.reply(shop.shopId, id, user.id, dto);
  }

  @RateLimit(WRITE_LIMIT)
  @Delete('reviews/:id/reply')
  @HttpCode(204)
  async removeReply(@CurrentShop() shop: ShopAccessInfo, @Param('id', ParseUUIDPipe) id: string) {
    this.admin(shop);
    await this.svc.removeReply(shop.shopId, id);
  }

  /** Şikâyet: kendi işletmesine gelen ya da herhangi bir yayındaki yorum (sistem sahibinin kuyruğuna düşer). */
  @RateLimit(REVIEW_LIMIT)
  @Post('reviews/:id/report')
  @HttpCode(200)
  report(@CurrentShop() shop: ShopAccessInfo, @CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReportReviewDto) {
    this.admin(shop);
    return this.reviews.report(this.actor(shop, user), id, dto);
  }

  // ── Başka işletmeye yorum (işletme adına) ──

  @Get('reviews/of/:slug/mine')
  mine(@CurrentShop() shop: ShopAccessInfo, @CurrentUser() user: AuthenticatedUser, @Param('slug', SlugPipe) slug: string) {
    this.admin(shop);
    return this.reviews.mine(this.actor(shop, user), slug);
  }

  @RateLimit(REVIEW_LIMIT)
  @Put('reviews/of/:slug')
  write(@CurrentShop() shop: ShopAccessInfo, @CurrentUser() user: AuthenticatedUser, @Param('slug', SlugPipe) slug: string, @Body() dto: ReviewDto) {
    this.admin(shop);
    return this.reviews.submit(this.actor(shop, user), slug, dto);
  }

  @RateLimit(REVIEW_LIMIT)
  @Delete('reviews/of/:slug')
  @HttpCode(204)
  async removeMine(@CurrentShop() shop: ShopAccessInfo, @CurrentUser() user: AuthenticatedUser, @Param('slug', SlugPipe) slug: string) {
    this.admin(shop);
    await this.reviews.removeMine(this.actor(shop, user), slug);
  }
}
