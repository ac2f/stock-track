import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppSetting } from './entities/app-setting.entity';
import { SystemSetting } from './entities/system-setting.entity';
import { ChangeRequestsModule } from '../change-requests/change-requests.module';
import { BusinessApprovalService } from './business-approval.service';
import { SettingsService } from './settings.service';
import { SettingsController } from './settings.controller';

/**
 * Çalışma-zamanı ayarları (işletme/proje kimliği). Belge ve portal modülleri
 * SettingsService'i kullanır.
 */
@Module({
  imports: [TypeOrmModule.forFeature([AppSetting, SystemSetting]), ChangeRequestsModule],
  controllers: [SettingsController],
  providers: [SettingsService, BusinessApprovalService],
  exports: [SettingsService, BusinessApprovalService],
})
export class SettingsModule {}
