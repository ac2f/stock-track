import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Req, Res, StreamableFile } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiTags } from '@nestjs/swagger';
import { RateLimit } from '../../common/cache/rate-limit';
import { downloadHeaders } from '../../common/files/upload-check.util';
import { Public } from '../../common/decorators/public.decorator';
import { ProofResponseDto } from '../field/dto/field.dto';
import { PrimaryOnly } from '../sync/sync.decorators';
import { PortalService } from './portal.service';

/**
 * Müşteri portalı — kimlik doğrulamasız (Public). Erişim tahmin edilemez
 * token ile sağlanır; tüm uçlar salt-okunur ve müşteriye kapsanmıştır.
 */
/** Herkese açık uçlar için ortak sınır: IP başına dakikada 120 (jeton tahmini ve tarama denemesine karşı). */
const PORTAL_LIMIT = {
  name: 'portal-ip',
  by: 'ip' as const,
  limit: 120,
  windowSeconds: 60,
  message: 'Çok sık istek yapıldı. Bir dakika sonra tekrar deneyin.',
};

/** Yanıt yazan portal uçları için daha sıkı sınır (IP başına dakikada 20). */
const PORTAL_WRITE_LIMIT = {
  name: 'portal-write-ip',
  by: 'ip' as const,
  limit: 20,
  windowSeconds: 60,
  message: 'Çok sık yanıt gönderildi. Bir dakika sonra tekrar deneyin.',
};

@ApiTags('portal')
@Controller({ path: 'portal', version: '1' })
export class PortalController {
  constructor(private readonly portalService: PortalService) {}

  @Public()
  @RateLimit(PORTAL_LIMIT)
  @Get(':token')
  summary(@Param('token') token: string) {
    return this.portalService.summary(token);
  }

  @Public()
  @RateLimit(PORTAL_LIMIT)
  @Get(':token/ledger')
  ledger(@Param('token') token: string) {
    return this.portalService.ledger(token);
  }

  /** Bitmemiş, borcu henüz yazılmamış işler. */
  @Public()
  @RateLimit(PORTAL_LIMIT)
  @Get(':token/pending')
  pending(@Param('token') token: string) {
    return this.portalService.pending(token);
  }

  @Public()
  @RateLimit(PORTAL_LIMIT)
  @Get(':token/documents')
  documents(@Param('token') token: string) {
    return this.portalService.documents(token);
  }

  // ── Prova onayı (tasarım): müşteri bağlantıdan görür, onaylar ya da düzeltme ister ──

  @Public()
  @RateLimit(PORTAL_LIMIT)
  @Get(':token/proofs')
  proofs(@Param('token') token: string) {
    return this.portalService.proofs(token);
  }

  @Public()
  @RateLimit(PORTAL_LIMIT)
  @Get(':token/proofs/:id/file')
  async proofFile(@Param('token') token: string, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const f = await this.portalService.proofFile(token, id);
    res.set(downloadHeaders(f.mimeType, f.fileName));
    return new StreamableFile(f.data);
  }

  @Public()
  @PrimaryOnly()
  @RateLimit(PORTAL_LIMIT, PORTAL_WRITE_LIMIT)
  @Post(':token/proofs/:id/approve')
  @HttpCode(200)
  approve(@Param('token') token: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ProofResponseDto, @Req() req: Request) {
    return this.portalService.respondProof(token, id, 'approved', dto.note, req.ip ?? null);
  }

  @Public()
  @PrimaryOnly()
  @RateLimit(PORTAL_LIMIT, PORTAL_WRITE_LIMIT)
  @Post(':token/proofs/:id/revision')
  @HttpCode(200)
  revision(@Param('token') token: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ProofResponseDto, @Req() req: Request) {
    return this.portalService.respondProof(token, id, 'revision', dto.note, req.ip ?? null);
  }

  // ── Müşteriye açılmış iş dosyaları ──

  @Public()
  @RateLimit(PORTAL_LIMIT)
  @Get(':token/files')
  files(@Param('token') token: string) {
    return this.portalService.files(token);
  }

  @Public()
  @RateLimit(PORTAL_LIMIT)
  @Get(':token/files/:id')
  async file(@Param('token') token: string, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const f = await this.portalService.file(token, id);
    res.set(downloadHeaders(f.mimeType, f.fileName));
    return new StreamableFile(f.data);
  }
}
