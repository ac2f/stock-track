import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, Max, Min } from 'class-validator';

/** Mali belge ayarları — kısmi güncelleme. */
export class UpdateFinanceDto {
  @IsOptional()
  @IsBoolean()
  vatEnabled?: boolean;

  /** Varsayılan KDV oranı (yüzde, en çok 2 ondalık). */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  vatDefaultRate?: number;

  @IsOptional()
  @IsIn(['excluded', 'included'])
  vatPriceMode?: 'excluded' | 'included';

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(720)
  defaultPaymentTermDays?: number;
}
