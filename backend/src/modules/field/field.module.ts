import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FieldAppointmentsController } from './controllers/field-appointments.controller';
import { FieldFilesController } from './controllers/field-files.controller';
import { FieldStagesController } from './controllers/field-stages.controller';
import { FieldAppointment } from './entities/field-appointment.entity';
import { FieldAttachment } from './entities/field-attachment.entity';
import { FieldProof } from './entities/field-proof.entity';
import { JobStageHistory } from './entities/job-stage-history.entity';
import { JobStage } from './entities/job-stage.entity';
import { FieldAppointmentsService } from './services/field-appointments.service';
import { FieldCustomerService } from './services/field-customer.service';
import { FieldFilesService } from './services/field-files.service';
import { JobStagesService } from './services/job-stages.service';

/**
 * Saha ve üretim (docs/SAHA.md): teklif/işe ek dosya, müşteri prova onayı, iş emri aşamaları + pano,
 * keşif/montaj takvimi. Mevcut iş kuyruğunu (processing) genişletir; ayrı bir iş sistemi kurmaz.
 * Müşteri tarafı (panel/portal) FieldCustomerService'i kullanır.
 */
@Module({
  imports: [TypeOrmModule.forFeature([FieldAttachment, FieldProof, FieldAppointment, JobStage, JobStageHistory])],
  controllers: [FieldFilesController, FieldStagesController, FieldAppointmentsController],
  providers: [FieldFilesService, FieldCustomerService, JobStagesService, FieldAppointmentsService],
  exports: [FieldCustomerService],
})
export class FieldModule {}
