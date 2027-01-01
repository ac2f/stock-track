import { IsCurrency } from '../../../common/validators/is-currency.decorator';
import {
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MinLength,
} from 'class-validator';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';

export class CreateProcessingRateDto {
  @IsString()
  @MinLength(2)
  name: string;

  // Birim verilmezse AREA (m²) varsayılır.
  @IsOptional()
  @IsEnum(MeasurementType)
  unit?: MeasurementType;

  @IsNumber()
  @Min(0)
  ratePerUnit: number;

  @IsOptional()
  @IsString()
  @IsCurrency()
  currency?: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
