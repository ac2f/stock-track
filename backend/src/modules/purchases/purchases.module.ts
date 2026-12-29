import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MaterialsModule } from '../materials/materials.module';
import { WarehousesModule } from '../warehouses/warehouses.module';
import { FiscalModule } from '../fiscal/fiscal.module';
import { PurchaseOrder } from './entities/purchase-order.entity';
import { PurchaseOrderItem } from './entities/purchase-order-item.entity';
import { PurchasesController } from './purchases.controller';
import { PurchaseUndoService } from './purchase-undo.service';
import { PurchasesService } from './purchases.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([PurchaseOrder, PurchaseOrderItem]),
    MaterialsModule, // PlatesService (stok artırımı) için
    WarehousesModule, // hedef depo çözümü için
    FiscalModule, // KDV hesabı, belge numarası, vade
  ],
  controllers: [PurchasesController],
  providers: [PurchasesService, PurchaseUndoService],
  exports: [PurchaseUndoService], // stok geçmişinden alım girişini silme
})
export class PurchasesModule {}
