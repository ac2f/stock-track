import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Supplier } from './entities/supplier.entity';
import { SupplierPayment } from './entities/supplier-payment.entity';
import { SupplierAccountsService } from './supplier-accounts.service';
import { SuppliersController } from './suppliers.controller';
import { SuppliersService } from './suppliers.service';

@Module({
  imports: [TypeOrmModule.forFeature([Supplier, SupplierPayment])],
  controllers: [SuppliersController],
  providers: [SuppliersService, SupplierAccountsService],
  exports: [SuppliersService, SupplierAccountsService],
})
export class SuppliersModule {}
