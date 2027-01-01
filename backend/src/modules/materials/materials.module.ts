import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { ChangeRequestsModule } from '../change-requests/change-requests.module';
import { CatalogApprovalGate } from './services/catalog-approval.service';
import { CatalogApprovalAppliers } from './services/catalog-approval.appliers';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SuppliersModule } from '../suppliers/suppliers.module';
import { WarehousesModule } from '../warehouses/warehouses.module';
import { CurrencyModule } from '../currency/currency.module';
import { CustomersModule } from '../customers/customers.module';
import { MaterialTemplate } from './entities/material-template.entity';
import { MaterialPlate } from './entities/material-plate.entity';
import { MaterialCategoryEntity } from './entities/material-category.entity';
import { MaterialBrand } from './entities/material-brand.entity';
import { MaterialColor } from './entities/material-color.entity';
import { MaterialSize } from './entities/material-size.entity';
import { MaterialThickness } from './entities/material-thickness.entity';
import { SupplierMaterialPrice } from './entities/supplier-material-price.entity';
import { StockLevel } from './entities/stock-level.entity';
import { PriceRule } from './entities/price-rule.entity';
import { PriceRuleEntry } from './entities/price-rule-entry.entity';
import { MaterialTemplatesController } from './controllers/material-templates.controller';
import { MaterialCategoriesController } from './controllers/material-categories.controller';
import { MaterialBrandsController } from './controllers/material-brands.controller';
import { MaterialColorsController } from './controllers/material-colors.controller';
import { MaterialSizesController } from './controllers/material-sizes.controller';
import { MaterialThicknessesController } from './controllers/material-thicknesses.controller';
import { PlatesController } from './controllers/plates.controller';
import { CatalogMaintenanceController } from './controllers/catalog-maintenance.controller';
import { PriceRulesController } from './controllers/price-rules.controller';
import { MaterialTemplatesService } from './services/material-templates.service';
import { MaterialCategoriesService } from './services/material-categories.service';
import { MaterialBrandsService } from './services/material-brands.service';
import { MaterialColorsService } from './services/material-colors.service';
import { MaterialSizesService } from './services/material-sizes.service';
import { MaterialThicknessesService } from './services/material-thicknesses.service';
import { PlatesService } from './services/plates.service';
import { CatalogDedupeService } from './services/catalog-dedupe.service';
import { PricingService } from './services/pricing.service';
import { PlateIntakeService } from './services/plate-intake.service';
import { TemplateCommunityService } from './services/template-community.service';
import { SupplierPricesService } from './services/supplier-prices.service';
import { PriceRulesService } from './services/price-rules.service';
import { PlateCostService } from './services/plate-cost.service';
import { PlateSuggestService } from './services/plate-suggest.service';

/**
 * Stok & Tedarik çekirdeği:
 * - Şablonlar (tekrarı önler)
 * - Kategoriye özel kataloglar (marka/renk/ebat/kalınlık)
 * - Plakalar (stok SKU)
 * - Tedarikçi piyasa fiyatları (karşılaştırma)
 * - Fiyat çatıları (bir grup malzemeye ortak referans fiyat)
 */
@Module({
  imports: [
    ChangeRequestsModule,
    TypeOrmModule.forFeature([
      MaterialTemplate,
      MaterialPlate,
      MaterialCategoryEntity,
      MaterialBrand,
      MaterialColor,
      MaterialSize,
      MaterialThickness,
      SupplierMaterialPrice,
      StockLevel,
      PriceRule,
      PriceRuleEntry,
    ]),
    SuppliersModule,
    WarehousesModule,
    CurrencyModule,
    CustomersModule, // konsinye sahibini (müşteri) doğrulamak için
    SettingsModule, // satış kâr yüzdesi / komisyon oranı için
  ],
  controllers: [
    MaterialCategoriesController,
    MaterialBrandsController,
    MaterialColorsController,
    MaterialSizesController,
    MaterialThicknessesController,
    MaterialTemplatesController,
    PlatesController,
    CatalogMaintenanceController,
    PriceRulesController,
  ],
  providers: [
    MaterialCategoriesService,
    MaterialBrandsService,
    MaterialColorsService,
    MaterialSizesService,
    MaterialThicknessesService,
    MaterialTemplatesService,
    PlatesService,
    CatalogDedupeService,
    PricingService,
    PlateIntakeService,
    TemplateCommunityService,
    SupplierPricesService,
    PriceRulesService,
    PlateCostService,
    PlateSuggestService,
    // Ayrıntılı katalogda ekleme/silme sistem sahibi onayına gider (docs/PLATFORM.md › Onay akışları).
    CatalogApprovalGate,
    CatalogApprovalAppliers,
  ],
  // Satın alma & işleme modülleri stok ayarı için PlatesService kullanır.
  exports: [
    CatalogApprovalGate,
    PlatesService,
    PlateIntakeService, // dükkânlar arası satış: karşı dükkânda şablon eşleme
    PlateCostService,
    MaterialTemplatesService,
    MaterialCategoriesService,
    CatalogDedupeService,
    PricingService,
  ],
})
export class MaterialsModule {}
