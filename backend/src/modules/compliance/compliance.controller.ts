import { Controller, ForbiddenException, Get, Logger, NotFoundException, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AnyShopMember } from '../../common/shop/shop-access.decorator';
import { AuditService } from '../audit/audit.service';
import type { ShopAccessInfo } from '../shops/shop-access.service';
import { ShopExportService } from './shop-export.service';

/** İndirme istemci tarafında bırakıldı (sekme kapandı, bağlantı koptu). */
export class DownloadAborted extends Error {}

/**
 * Geri basınçlı yazıcı: arabellek dolunca boşalmayı bekler. Bağlantı kapanırsa bekleme biter (`DownloadAborted`);
 * yoksa yarıda bırakılan indirme sonsuza dek beklerdi.
 */
export function responseWriter(res: Pick<Response, 'write' | 'on' | 'once' | 'off' | 'destroyed'>) {
  return (chunk: string) =>
    new Promise<void>((resolve, reject) => {
      if (res.destroyed) return reject(new DownloadAborted());
      if (res.write(chunk)) return resolve();
      const done = (err?: Error) => {
        res.off('drain', onDrain);
        res.off('close', onClose);
        if (err) reject(err);
        else resolve();
      };
      const onDrain = () => done();
      const onClose = () => done(new DownloadAborted());
      res.once('drain', onDrain);
      res.once('close', onClose);
    });
}

type Req2 = Request & { shopAccess?: ShopAccessInfo };

/** İşletme verisinin dışa aktarımı (ayrılış/taşınabilirlik): yalnız işletme yöneticisi ve sistem sahibi. */
@ApiTags('compliance')
@ApiBearerAuth()
@AnyShopMember()
@Controller({ path: 'compliance/shop-export', version: '1' })
export class ComplianceController {
  private readonly logger = new Logger(ComplianceController.name);

  constructor(
    private readonly exporter: ShopExportService,
    private readonly audit: AuditService,
  ) {}

  private access(req: Req2): ShopAccessInfo {
    const a = req.shopAccess;
    if (!a || !(a.isOwner || a.isAdmin)) throw new ForbiddenException('Dışa aktarımı yalnız işletme yöneticisi yapabilir.');
    return a;
  }

  /** Tablolar ve satır sayıları. */
  @Get('tables')
  async tables(@Req() req: Req2) {
    const a = this.access(req);
    const counts = await this.exporter.counts(a.shopId);
    return this.exporter.tables().map((t) => ({ name: t.name, rows: counts[t.name] ?? 0 }));
  }

  /** Tüm veri tek JSON dosyası (akış). `?table=<ad>&format=csv` ile tek tablo CSV. */
  @Get()
  async download(@Req() req: Req2, @Res() res: Response, @Query('table') table?: string, @Query('format') format?: string) {
    const a = this.access(req);
    const write = responseWriter(res);
    const stamp = new Date().toISOString().slice(0, 10);
    try {
      if (format === 'csv') {
        if (!table || !this.exporter.tables().some((t) => t.name === table)) throw new NotFoundException('Tablo bulunamadı.');
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${table}-${stamp}.csv"`);
        await this.exporter.streamCsv(a.shopId, table, write);
      } else {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="isletme-verisi-${stamp}.json"`);
        await this.exporter.streamJson(a.shopId, write);
      }
    } catch (err) {
      if (err instanceof DownloadAborted) return;
      if (!res.headersSent) throw err;
      // Başlamış yanıta hata gövdesi yazılamaz: bağlantı kesilir ki tarayıcı yarım dosyayı "indi" saymasın.
      this.logger.error(`Dışa aktarım yarıda kaldı: ${(err as Error).message}`);
      res.destroy();
      return;
    }
    res.end();
    await this.audit.record({
      action: 'export',
      entity: 'shops',
      entityId: a.shopId,
      summary: table ? `İşletme verisi dışa aktarıldı (${table}, CSV)` : 'İşletme verisinin tamamı dışa aktarıldı (JSON)',
    });
  }
}

