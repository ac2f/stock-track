import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CurrencyModule } from '../currency/currency.module';
import { Customer } from '../customers/entities/customer.entity';
import { CustomerLedgerEntry } from '../customers/entities/customer-ledger-entry.entity';
import { Payment } from '../customers/entities/payment.entity';
import { ProcessingJob } from '../processing/entities/processing-job.entity';
import { PurchaseOrder } from '../purchases/entities/purchase-order.entity';
import { MaterialPlate } from '../materials/entities/material-plate.entity';
import { StockLevel } from '../materials/entities/stock-level.entity';
import { FormatChange } from './entities/format-change.entity';
import { Sale } from '../sales/entities/sale.entity';
import { ExpensesModule } from '../expenses/expenses.module';
import { SuppliersModule } from '../suppliers/suppliers.module';
import { MaterialsModule } from '../materials/materials.module';
import { ReportsController } from './reports.controller';
import { DashboardService } from './services/dashboard.service';
import { FinancialReportsService } from './services/financial-reports.service';
import { InventoryReportsService } from './services/inventory-reports.service';
import { ProfitAnalysisService } from './services/profit-analysis.service';
import { DataCheckController } from './data-check.controller';
import { DataCheckService } from './services/data-check.service';
import { ComparisonService } from './services/comparison.service';
import { WasteReportService } from './services/waste-report.service';

/**
 * Mali raporlama — mevcut tablolar salt-okunur toplulaştırılır.
 * Entity'leri forFeature ile kaydetmek repository injection için yeterlidir.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Customer,
      CustomerLedgerEntry,
      Payment,
      ProcessingJob,
      PurchaseOrder,
      MaterialPlate,
      StockLevel,
      Sale,
      FormatChange,
    ]),
    CurrencyModule, // dövizli alımların toplamı
    ExpensesModule, // mali borca bekleyen sürekli giderleri katmak için
    SuppliersModule, // mali borca tedarikçi borcunu katmak için
    MaterialsModule, // stok değeri: alış maliyeti (PlateCostService)
  ],
  controllers: [ReportsController, DataCheckController],
  providers: [
    DashboardService,
    FinancialReportsService,
    InventoryReportsService,
    ProfitAnalysisService,
    WasteReportService,
    ComparisonService,
    DataCheckService,
  ],
  // Documents modülü, Excel/CSV dışa aktarımda rapor servislerini kullanır.
  exports: [
    DashboardService,
    FinancialReportsService,
    InventoryReportsService,
    ComparisonService,
  ],
})
export class ReportsModule {}
