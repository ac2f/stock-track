import { Controller, Get, Param, Req, Res, StreamableFile } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { RateLimit } from '../../common/cache/rate-limit';
import { Public } from '../../common/decorators/public.decorator';
import { imageHeaders } from '../showcase/showcase-http';
import { previewHtml, previewOrigin } from './link-preview.html';
import { LinkPreviewService } from './link-preview.service';

const PAGE_LIMIT = { name: 'link-preview-ip', by: 'ip' as const, limit: 120, windowSeconds: 60, message: 'Çok sık istek yapıldı. Bir dakika sonra tekrar deneyin.' };
/** Resim çizmek işlemci yorar: daha sıkı sınır. */
const CARD_LIMIT = { ...PAGE_LIMIT, name: 'link-preview-card-ip', limit: 30 };

/**
 * Mesajlaşma uygulamalarının bağlantı önizlemesi. nginx, /teklif, /portal ve /i adreslerini isteyen önizleme
 * robotlarını buraya yönlendirir (frontend/nginx.conf); insanlar aynı adreste uygulamanın kendisini görür.
 */
@ApiTags('link-preview')
@Controller({ path: 'public/link-preview', version: '1' })
export class LinkPreviewController {
  constructor(private readonly previews: LinkPreviewService) {}

  @Public()
  @RateLimit(CARD_LIMIT)
  @Get('teklif/:token/kart.png')
  async card(@Param('token') token: string, @Res({ passthrough: true }) res: Response) {
    const png = await this.previews.quoteCard(token);
    res.set({ ...imageHeaders('image/png'), 'Cache-Control': 'private, max-age=300', 'X-Robots-Tag': 'noindex' });
    return new StreamableFile(png);
  }

  @Public()
  @RateLimit(PAGE_LIMIT)
  @Get(':kind/:key')
  async page(@Param('kind') kind: string, @Param('key') key: string, @Req() req: Request, @Res() res: Response) {
    const p = await this.previews.page(kind, key);
    const origin = previewOrigin(req.headers.host, req.headers['x-forwarded-proto']);
    res.set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-cache', ...(p.private ? { 'X-Robots-Tag': 'noindex' } : {}) });
    res.send(previewHtml(p, origin, `/${encodeURIComponent(kind)}/${encodeURIComponent(key)}`));
  }
}
