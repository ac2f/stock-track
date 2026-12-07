import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SystemSetting } from '../settings/entities/system-setting.entity';
import { AccountController, MySessionsController } from './account.controller';
import { AccountService } from './account.service';
import { BrandingService } from './branding.service';
import { IssuedLicense } from './entities/issued-license.entity';
import { Plan } from './entities/plan.entity';
import { UserSession } from './entities/user-session.entity';
import { IssuedLicensesController } from './issued-licenses.controller';
import { IssuedLicensesService } from './issued-licenses.service';
import { LicenseGuard } from './license.guard';
import { LicenseSigner } from './license-signer.service';
import { LicenseService } from './license.service';
import { LicensingAdminController, BrandingController } from './licensing.controller';
import { LimitsService } from './limits.service';
import { PlansService } from './plans.service';
import { SessionsService } from './sessions.service';

/**
 * Lisanslama: paketler, işletme limitleri, cihaz oturumları, kurulum lisansı ve marka (docs/LISANSLAMA.md).
 * Global: kimlik doğrulama, dükkân erişimi ve dükkân servisi bu servislere bağlıdır.
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([Plan, UserSession, SystemSetting, IssuedLicense])],
  controllers: [LicensingAdminController, IssuedLicensesController, BrandingController, AccountController, MySessionsController],
  providers: [LicenseSigner, IssuedLicensesService, LicenseService, LimitsService, PlansService, SessionsService, BrandingService, AccountService, LicenseGuard],
  exports: [LicenseService, LimitsService, PlansService, SessionsService, BrandingService, AccountService, LicenseGuard],
})
export class LicensingModule {}
