import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RateLimit } from '../../common/cache/rate-limit';
import { Public } from '../../common/decorators/public.decorator';
import { PrimaryOnly } from '../sync/sync.decorators';
import { PublicQuoteDecisionDto } from './dto/quote-share.dto';
import { QuoteShareService } from './services/quote-share.service';

const READ_LIMIT = { name: 'quote-link-ip', by: 'ip' as const, limit: 120, windowSeconds: 60, message: 'Çok sık istek yapıldı. Bir dakika sonra tekrar deneyin.' };
const WRITE_LIMIT = { name: 'quote-link-write-ip', by: 'ip' as const, limit: 10, windowSeconds: 60, message: 'Çok sık yanıt gönderildi. Bir dakika sonra tekrar deneyin.' };

/** Herkese açık teklif bağlantısı: müşteri hesap açmadan görür, onaylar, reddeder ya da değişiklik ister. */
@ApiTags('public-quote')
@Controller({ path: 'public/quotes', version: '1' })
export class PublicQuoteController {
  constructor(private readonly share: QuoteShareService) {}

  @Public()
  @RateLimit(READ_LIMIT)
  @Get(':token')
  view(@Param('token') token: string, @Query('preview') preview?: string) {
    return this.share.visit(token, preview === '1');
  }

  @Public()
  @PrimaryOnly()
  @RateLimit(READ_LIMIT, WRITE_LIMIT)
  @Post(':token/:decision')
  @HttpCode(200)
  decide(@Param('token') token: string, @Param('decision') decision: string, @Body() dto: PublicQuoteDecisionDto) {
    if (decision === 'note') return this.share.addNote(token, dto.note, dto.name);
    const d = decision === 'accept' ? 'accepted' : decision === 'reject' ? 'rejected' : decision === 'revision' ? 'revision' : null;
    if (!d) return this.share.publicView(token);
    return this.share.decide(token, d, dto.note, dto.name, dto.seen);
  }
}
