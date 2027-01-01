import { IsCurrency } from '../../../common/validators/is-currency.decorator';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class PurchaseItemDto {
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

  @IsUUID()
  plateId: string;

  @IsNumber()
  @Min(0.01)
  quantity: number;

  @IsNumber()
  @Min(0)
  unitPrice: number;

  // Tabaka malzemede alınan parçanın ölçüsü (ops.) — m² maliyeti bundan hesaplanır.
  @IsOptional()
  @IsNumber()
  @Min(1)
  widthMm?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  heightMm?: number;
}

export class CreatePurchaseDto {
  // Fiyatlar KDV hariç mi dahil mi (işletmede KDV açıkken; verilmezse işletme ayarı).
  @IsOptional()
  @IsIn(['excluded', 'included', 'none'])
  vatMode?: 'excluded' | 'included' | 'none';

  /** true: tutar tedarikçinin hesabına borç yazılır; false: peşin ödendi. */
  @IsOptional()
  @Transform(({ obj }) => (obj as { onCredit?: unknown }).onCredit)
  @IsBoolean()
  onCredit?: boolean;

  // Ödeme koşulu (gün); verilmezse işletme varsayılanı (borç yazılan alımda vadesiz).
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(720)
  paymentTermDays?: number;

  @IsUUID()
  supplierId: string;

  @IsOptional()
  @IsUUID()
  vehicleId?: string;

  // Malların gireceği depo; verilmezse varsayılan (Merkez) depo.
  @IsOptional()
  @IsUUID()
  warehouseId?: string;

  // Belirtilmezse satın alma tarihi 'şimdi' kabul edilir.
  @IsOptional()
  @IsDateString()
  purchaseDate?: string;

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
  @Type(() => PurchaseItemDto)
  items: PurchaseItemDto[];
}
