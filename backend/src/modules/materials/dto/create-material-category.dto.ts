import {
  IsBoolean,
  IsEmpty,
  IsIn,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';
import {
  MeasurementType,
  MATERIAL_MEASUREMENT_TYPES,
} from '../../../common/enums/measurement-type.enum';

export class CreateMaterialCategoryDto {
  @IsString()
  @MinLength(2)
  name: string;

  /** Teknik kod her zaman addan üretilir (çakışırsa -2, -3…); elle gönderilen reddedilir. */
  @IsEmpty({ message: 'Malzeme türünün kodu elle verilemez; sistem addan üretir.' })
  code?: string;

  @IsOptional()
  @IsIn(MATERIAL_MEASUREMENT_TYPES)
  defaultMeasurementType?: MeasurementType;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
