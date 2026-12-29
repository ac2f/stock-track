import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { EntityManager } from 'typeorm';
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
import { OwnerMaterialsService } from './owner-materials.service';
import { StockController } from './stock.controller';
import { StockCountsService } from './stock-counts.service';
import { PurchasesModule } from '../purchases/purchases.module';
import { StockEntryRemovalService } from './stock-entry-removal.service';
import { StockHistoryService } from './stock-history.service';
import { StockLedgerService } from './stock-ledger.service';
import { LimitsService } from '../licensing/limits.service';
import { IMPORT_LIMIT_HOOK, ImportLimitHook, ImportLimitKind } from './import/import-limit.hook';

/** İçe aktarma türü → kullanım limiti (tedarikçi için limit yok). */
const IMPORT_TO_USAGE = { plates: 'stock', customers: 'customer', suppliers: null } as const;

/**
 * Stok hareket defteri, sayım, toplu içe aktarma ve kurulum sihirbazı. Defter satırlarını
 * PlatesService.adjustStock yazar (stock-ledger.ts); burada okuma/rapor ve iş akışları var.
 * Limit denetimi: import/import-limit.hook.ts; IMPORT_LIMIT_HOOK aşağıda LimitsService'e bağlanır.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([StockMovement, StockCount, StockCountLine, ShopSetup, Customer, Supplier]),
    MaterialsModule,
    WarehousesModule,
    PurchasesModule, // alımla giren malı geçmişten silme
  ],
  exports: [OwnerMaterialsService],
  controllers: [StockController, ImportController, ShopSetupController],
  providers: [
    StockLedgerService,
    StockHistoryService,
    StockEntryRemovalService,
    OwnerMaterialsService,
    StockCountsService,
    ImportService,
    ShopSetupService,
    // Kullanım limitleri (docs/LISANSLAMA.md): içe aktarılacak yeni kayıt sayısı limite sığmıyorsa hiçbir şey yazılmaz.
    {
      provide: IMPORT_LIMIT_HOOK,
      inject: [LimitsService],
      useFactory: (limits: LimitsService): ImportLimitHook => ({
        assertCanAdd: async (shopId: string, kind: ImportLimitKind, count: number, manager?: EntityManager) => {
          const usage = IMPORT_TO_USAGE[kind];
          if (usage) await limits.assertCanAdd(shopId, usage, count, manager);
        },
      }),
    },
  ],
})
export class StockModule {}
