import { Controller, Get, Param, ParseUUIDPipe, Query, Res, StreamableFile } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { RateLimit } from '../../common/cache/rate-limit';
import { Public } from '../../common/decorators/public.decorator';
import { PageDto, QueryPublicShopsDto } from './dto/showcase.dto';
import { PublicShowcaseService } from './public-showcase.service';
import { imageHeaders, SlugPipe } from './showcase-http';

/** Herkese açık uçlar için sınır: IP başına dakikada 90 (tarama ve yük denemesine karşı). */
const PUBLIC_LIMIT = {
  name: 'vitrin-ip',
  by: 'ip' as const,
  limit: 90,
  windowSeconds: 60,
  message: 'Çok sık istek yapıldı. Bir dakika sonra tekrar deneyin.',
};

/** Görseller sayfa başına birkaç tane istenir: ayrı (daha geniş) sınır. */
const IMAGE_LIMIT = { name: 'vitrin-img-ip', by: 'ip' as const, limit: 240, windowSeconds: 60, message: 'Çok sık istek yapıldı. Bir dakika sonra tekrar deneyin.' };

/**
 * Vitrin — OTURUMSUZ (Public), salt-okunur, hız sınırlı. Yalnız profili açık ve sistem tarafından kaldırılmamış
 * işletmeler görünür; hiçbir iç veri (cari, fiyat, stok, kullanıcı) bu uçlardan dönmez (PublicShowcaseService).
 * Kimlik olarak dahili uuid değil kısa ad (slug) kullanılır. Yerel sunucuda çalışmaz: vitrin merkezde yaşar.
 */
@ApiTags('public-showcase')
@Controller({ path: 'public', version: '1' })
export class PublicShowcaseController {
  constructor(private readonly svc: PublicShowcaseService) {}

  @Public()
  @RateLimit(PUBLIC_LIMIT)
  @Get('shops')
  list(@Query() q: QueryPublicShopsDto) {
    return this.svc.list(q);
  }

  @Public()
  @RateLimit(PUBLIC_LIMIT)
  @Get('shops/facets')
  facets(@Query('il') il?: string) {
    return this.svc.facets(il?.slice(0, 60));
  }

  @Public()
  @RateLimit(PUBLIC_LIMIT)
  @Get('shops/:slug')
  detail(@Param('slug', SlugPipe) slug: string) {
    return this.svc.detail(slug);
  }

  /** Fiyat hesaplayıcı: işletmenin vitrinde gösterdiği hizmet fiyatları (tahmini). */
  @Public()
  @RateLimit(PUBLIC_LIMIT)
  @Get('shops/:slug/prices')
  prices(@Param('slug', SlugPipe) slug: string) {
    return this.svc.priceList(slug);
  }

  @Public()
  @RateLimit(PUBLIC_LIMIT)
  @Get('shops/:slug/reviews')
  reviews(@Param('slug', SlugPipe) slug: string, @Query() q: PageDto) {
    return this.svc.reviews(slug, q);
  }

  @Public()
  @RateLimit(IMAGE_LIMIT)
  @Get('shops/:slug/logo')
  async logo(@Param('slug', SlugPipe) slug: string, @Res({ passthrough: true }) res: Response) {
    const png = await this.svc.logo(slug);
    res.set(imageHeaders('image/png'));
    return new StreamableFile(png);
  }

  @Public()
  @RateLimit(IMAGE_LIMIT)
  @Get('shops/:slug/photos/:photoId')
  async photo(@Param('slug', SlugPipe) slug: string, @Param('photoId', ParseUUIDPipe) photoId: string, @Res({ passthrough: true }) res: Response) {
    const f = await this.svc.photo(slug, photoId);
    res.set(imageHeaders(f.mime));
    return new StreamableFile(f.data);
  }

  /** Öne çıkanlar şeridi. */
  @Public()
  @RateLimit(PUBLIC_LIMIT)
  @Get('showcase')
  showcase() {
    return this.svc.showcase();
  }

  @Public()
  @RateLimit(IMAGE_LIMIT)
  @Get('showcase/items/:itemId/image')
  async itemImage(@Param('itemId', ParseUUIDPipe) itemId: string, @Res({ passthrough: true }) res: Response) {
    const f = await this.svc.itemImage(itemId);
    res.set(imageHeaders(f.mime));
    return new StreamableFile(f.data);
  }
}
