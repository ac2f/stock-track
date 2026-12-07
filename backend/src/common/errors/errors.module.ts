import { Module } from '@nestjs/common';
import { ClientErrorsController, ErrorsAdminController } from './errors.controller';

@Module({ controllers: [ClientErrorsController, ErrorsAdminController] })
export class ErrorsModule {}
