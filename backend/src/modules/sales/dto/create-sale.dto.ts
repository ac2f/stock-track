import { IsCurrency } from '../../../common/validators/is-currency.decorator';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsDateString,
  IsEnum,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  OwnerSettlementType,
  SaleStockSource,
} from '../../../common/enums/sale-source.enum';
import {
  MeasurementType,
  MATERIAL_MEASUREMENT_TYPES,
} from '../../../common/enums/measurement-type.enum';

export class SaleItemDto {
  // KDV oranı (yüzde); yalnız işletmede KDV açıkken kullanılır, verilmezse varsayılan oran.
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  vatRate?: number;

  // Tevkifat payı (n/10): 0–10.
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10)
  withholdingTenths?: number;

  // Stoktaki malzeme seçildiğinde plaka kimliği. Serbest (stoksuz) satış
  // kaleminde boş bırakılır → stok hareketi olmaz, yalnızca cariye yansır.
  @IsOptional()
  @IsUUID()
  plateId?: string;

  // Serbest (stoksuz) kalemde malzemenin adı — fiş/ekstrede görünür.
  @IsOptional()
  @IsString()
  itemName?: string;

  // Serbest kalemde fiyatlama birimi (m²/metre/adet). Plaka varsa ölçüm tipinden gelir.
  @IsOptional()
  @IsIn(MATERIAL_MEASUREMENT_TYPES)
  billingUnit?: MeasurementType;

  @IsNumber()
  @Min(0.01)
  quantity: number;

  @IsNumber()
  @Min(0)
  unitPrice: number;

  // Plaka seçilen kalemde stok kaynağı zorunludur; serbest kalemde verilmez.
  @IsOptional()
  @IsEnum(SaleStockSource)
  stockSource?: SaleStockSource;

  // Kalem notu — cari ekstrede satış açıklamasına eklenir.
  @IsOptional()
  @IsString()
  description?: string;

  // Tabaka (AREA) malzemede satılan parçanın ebadı (mm). Stoktan kalan boy
  // bu parçanın boyu kadar (tam genişlikte şerit) otomatik düşülür.
  @IsOptional()
  @IsNumber()
  @Min(0)
  widthMm?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  heightMm?: number;

  /**
   * Asgari fiyatlandırma uygulandıysa faturalanan ölçü (m² / metre / adet): satır tutarı
   * bunun üzerinden hesaplanır (teklif dönüşümünde tekliftekiyle aynı tutar).
   */
  @IsOptional()
  @IsNumber()
  @Min(0)
  billedMeasure?: number;

  /**
   * Tabaka (AREA) malzemede "tabakanın tamamı kullanıldı": kesilen parça değil tabakanın
   * tamamı stoktan düşülür (kalan fire sayılır, stokta görünmez).
   */
  @IsOptional()
  @IsBoolean()
  consumeWhole?: boolean;

  // İşin yapıldığı makine (yalnız rapor ve üretim kuyruğu; fiyatı/cariyi değiştirmez).
  @IsOptional()
  @IsUUID()
  machineId?: string;

  // Üçüncü kişi malzemesinde (stockSource != business) gereklidir.
  @IsOptional()
  @IsEnum(OwnerSettlementType)
  ownerSettlement?: OwnerSettlementType;

  // ownerSettlement = manual_amount → sahibe verilecek tutar.
  @IsOptional()
  @IsNumber()
  @Min(0)
  ownerAmount?: number;

  // ownerSettlement = commission_percent → işletme komisyon yüzdesi (0–100).
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  commissionPercent?: number;
}

export class CreateSaleDto {
  // Fiyatlar KDV hariç mi dahil mi (işletmede KDV açıkken; verilmezse işletme ayarı).
  @IsOptional()
  @IsIn(['excluded', 'included', 'none'])
  vatMode?: 'excluded' | 'included' | 'none';

  // Ödeme koşulu (gün); verilmezse müşteri varsayılanı, o da yoksa işletme varsayılanı.
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(720)
  paymentTermDays?: number;

  // Kredi limiti aşılsa da devam et (yalnız işletme yöneticisi/sahibi için geçerli).
  @IsOptional()
  @IsBoolean()
  creditOverride?: boolean;

  @IsUUID()
  buyerCustomerId: string;

  // Satılan malzeme üçüncü kişiye aitse sahibi (müşteri).
  @IsOptional()
  @IsUUID()
  ownerCustomerId?: string;

  // Stok düşülecek kaynak depo; verilmezse varsayılan (Merkez) depo.
  @IsOptional()
  @IsUUID()
  warehouseId?: string;

  @IsOptional()
  @IsDateString()
  saleDate?: string;

  @IsOptional()
  @IsString()
  @IsCurrency()
  currency?: string;

  @IsOptional()
  @IsString()
  note?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SaleItemDto)
  items: SaleItemDto[];
}
