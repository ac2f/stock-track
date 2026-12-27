import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RateLimit } from '../../common/cache/rate-limit';
import { Public } from '../../common/decorators/public.decorator';
import { PrimaryOnly } from '../sync/sync.decorators';
import { ShowcaseQuoteRequestDto } from './dto/showcase.dto';
import { SlugPipe } from './showcase-http';
import { ShowcaseRequestService } from './showcase-request.service';

/** Vitrindeki tek yazma ucu: üye olmadan teklif isteği. Yanıtta kayıt kimliği ya da işletme bilgisi dönmez. */
@ApiTags('public-showcase')
@Controller({ path: 'public', version: '1' })
export class PublicQuoteRequestController {
  constructor(private readonly svc: ShowcaseRequestService) {}

  @Public()
  @PrimaryOnly()
  @RateLimit(
    { name: 'vitrin-istek-dk', by: 'ip', limit: 5, windowSeconds: 60, message: 'Çok sık istek gönderildi. Bir dakika sonra tekrar deneyin.' },
    { name: 'vitrin-istek-saat', by: 'ip', limit: 15, windowSeconds: 3600, message: 'Bu bağlantıdan çok fazla teklif isteği gönderildi. Bir saat sonra tekrar deneyin.' },
  )
  @HttpCode(201)
  @Post('shops/:slug/quote-requests')
  create(@Param('slug', SlugPipe) slug: string, @Body() dto: ShowcaseQuoteRequestDto) {
    return this.svc.create(slug, dto);
  }
}
