import { Module } from '@nestjs/common';
import { ComplianceController } from './compliance.controller';
import { ShopExportService } from './shop-export.service';

/** KVKK ve veri taşınabilirliği: işletme dışa aktarma (müşteri/kullanıcı dışa aktarımı kendi modüllerinde). */
@Module({
  controllers: [ComplianceController],
  providers: [ShopExportService],
  exports: [ShopExportService],
})
export class ComplianceModule {}
