import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChangeRequestAppliers } from './change-request-appliers';
import { ChangeRequest } from './change-request.entity';
import { ChangeRequestsAdminController } from './change-requests-admin.controller';
import { ChangeRequestsController } from './change-requests.controller';
import { ChangeRequestsService } from './change-requests.service';

/**
 * Sistem sahibi onayına giden değişiklik talepleri (docs/PLATFORM.md › Onay akışları).
 * Hiçbir alan modülüne bağımlı değildir: talepleri açan ve onayda uygulayan kod ilgili modüldedir
 * (uygulayıcılar ChangeRequestAppliers'a açılışta kaydedilir).
 */
@Module({
  imports: [TypeOrmModule.forFeature([ChangeRequest])],
  controllers: [ChangeRequestsController, ChangeRequestsAdminController],
  providers: [ChangeRequestsService, ChangeRequestAppliers],
  exports: [ChangeRequestsService, ChangeRequestAppliers],
})
export class ChangeRequestsModule {}
