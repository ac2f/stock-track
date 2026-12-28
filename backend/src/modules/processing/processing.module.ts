import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MaterialsModule } from '../materials/materials.module';
import { CustomersModule } from '../customers/customers.module';
import { WarehousesModule } from '../warehouses/warehouses.module';
import { CurrencyModule } from '../currency/currency.module';
import { SettingsModule } from '../settings/settings.module';
import { ProcessingRate } from './entities/processing-rate.entity';
import { ProcessingJob } from './entities/processing-job.entity';
import { Machine } from './entities/machine.entity';
import { ProcessingRatesController } from './controllers/processing-rates.controller';
import { ProcessingController } from './controllers/processing.controller';
import { MachinesController } from './controllers/machines.controller';
import { ProcessingRatesService } from './services/processing-rates.service';
import { ProcessingService } from './services/processing.service';
import { MachinesService } from './services/machines.service';
import { MachineLoadService } from './services/machine-load.service';
import { RecurringJob } from './entities/recurring-job.entity';
import { Customer } from '../customers/entities/customer.entity';
import { RecurringJobsController } from './controllers/recurring-jobs.controller';
import { RecurringJobsService } from './services/recurring-jobs.service';
import { PlatformModule } from '../platform/platform.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([ProcessingRate, ProcessingJob, Machine, RecurringJob, Customer]),
    MaterialsModule, // stok düşümü (PlatesService)
    CustomersModule, // cariye borç yazımı (CustomerAccountService)
    WarehousesModule, // kaynak depo çözümü
    CurrencyModule, // baz para çevrimi
    SettingsModule, // süreyle işte asgari süre
    PlatformModule, // makine türü doğrulaması (rehber alanları)
  ],
  controllers: [
    ProcessingRatesController,
    ProcessingController,
    MachinesController,
    RecurringJobsController,
  ],
  providers: [ProcessingRatesService, ProcessingService, MachinesService, RecurringJobsService, MachineLoadService],
  // Teklif modülü, dönüşümde ProcessingService.persist kullanır.
  exports: [ProcessingService, RecurringJobsService, MachineLoadService],
})
export class ProcessingModule {}
