import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomersModule } from '../customers/customers.module';
import { FieldModule } from '../field/field.module';
import { SettingsModule } from '../settings/settings.module';
import { Sale } from '../sales/entities/sale.entity';
import { ProcessingJob } from '../processing/entities/processing-job.entity';
import { PortalController } from './portal.controller';
import { PortalService } from './portal.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Sale, ProcessingJob]),
    CustomersModule, // CustomersService + CustomerAccountService
    FieldModule, // prova onayı ve müşteriye açık iş dosyaları
    SettingsModule, // SettingsService → işletme adı (portal başlığı)
  ],
  controllers: [PortalController],
  providers: [PortalService],
  exports: [PortalService],
})
export class PortalModule {}
