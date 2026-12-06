import { Controller, Get, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CatalogApprovalGate, pendingResponse } from '../services/catalog-approval.service';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CatalogDedupeService } from '../services/catalog-dedupe.service';
import { ShopScope } from '../../../common/shop/shop-access.decorator';

/**
 * Katalog bakımı (yalnızca İşletme Sahibi): geçmişte oluşmuş tür/marka/renk/
 * ebat/kalınlık/şablon kopyalarını bulur ve birleştirir.
 *
 * Birleştirme yıkıcı DEĞİLDİR: kopyalara bağlı stok, teklif, satış ve cari
 * kayıtları korunan katalog satırına taşınır, hiçbiri silinmez.
 */
@ApiTags('materials')
@ApiBearerAuth()
@ShopScope('catalog')
@Controller({ path: 'material-catalog', version: '1' })
export class CatalogMaintenanceController {
  constructor(
    private readonly dedupe: CatalogDedupeService,
    private readonly approval: CatalogApprovalGate,
  ) {}

  /** Kopyaları yalnızca listeler — hiçbir şey değiştirmez (ön izleme). */
  @Get('duplicates')
  preview() {
    return this.dedupe.preview();
  }

  /** Kopyaları birleştirir; sonuç raporunu döner. */
  @Post('dedupe')
  async apply(@Res({ passthrough: true }) res: Response) {
    // Ayrıntılı kipte malzeme/ürün türü kopyalarının silinmesi onaya gider (marka/renk/ebat kopyaları
    // tek başına onaysız birleşir: seçilebilir ürün oluşturmazlar).
    if (await this.approval.required()) {
      const report = await this.dedupe.preview();
      if (report.categories.length || report.templates.length) {
        res.status(202);
        return pendingResponse(
          await this.approval.submitDedupe(report),
          'Katalog kopya temizliği sistem yöneticisinin onayına gönderildi. Onaylanana dek katalog olduğu gibi durur.',
        );
      }
    }
    return this.dedupe.applyUntilStable();
  }
}
