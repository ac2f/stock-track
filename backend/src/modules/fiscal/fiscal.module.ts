import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomersModule } from '../customers/customers.module';
import { SettingsModule } from '../settings/settings.module';
import { ChequesController, InstallmentsController } from './fiscal.controller';
import { ChequesService } from './cheques.service';
import { FiscalService } from './fiscal.service';
import { InstallmentsService } from './installments.service';
import { Cheque } from './entities/cheque.entity';
import { Installment, InstallmentPayment, InstallmentPlan } from './entities/installment.entity';

/**
 * Mali belgeler (docs/MALI.md): KDV/tevkifat hesabı, belge numarası, vade, kredi limiti,
 * çek/senet portföyü, taksitli tahsilat planı. Satış, teklif ve satın alma FiscalService'i kullanır.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Cheque, InstallmentPlan, Installment, InstallmentPayment]),
    SettingsModule,
    CustomersModule,
  ],
  controllers: [ChequesController, InstallmentsController],
  providers: [FiscalService, ChequesService, InstallmentsService],
  exports: [FiscalService],
})
export class FiscalModule {}
