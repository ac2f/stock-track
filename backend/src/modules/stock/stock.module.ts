import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MaterialsModule } from '../materials/materials.module';
import { WarehousesModule } from '../warehouses/warehouses.module';
import { Customer } from '../customers/entities/customer.entity';
import { Supplier } from '../suppliers/entities/supplier.entity';
import { ShopSetup } from './entities/shop-setup.entity';
import { StockCount, StockCountLine } from './entities/stock-count.entity';
import { StockMovement } from './entities/stock-movement.entity';
import { ImportController } from './import/import.controller';
import { ImportService } from './import/import.service';
import { ShopSetupController } from './shop-setup.controller';
import { ShopSetupService } from './shop-setup.service';
import { StockController } from './stock.controller';
import { StockCountsService } from './stock-counts.service';
import { StockLedgerService } from './stock-ledger.service';

/**
 * Stok hareket defteri, sayım, toplu içe aktarma ve kurulum sihirbazı. Defter satırlarını
 * PlatesService.adjustStock yazar (stock-ledger.ts); burada okuma/rapor ve iş akışları var.
 * Limit denetimi: import/import-limit.hook.ts (limit paketi birleşince IMPORT_LIMIT_HOOK sağlanır).
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([StockMovement, StockCount, StockCountLine, ShopSetup, Customer, Supplier]),
    MaterialsModule,
    WarehousesModule,
  ],
  controllers: [StockController, ImportController, ShopSetupController],
  providers: [StockLedgerService, StockCountsService, ImportService, ShopSetupService],
})
export class StockModule {}
