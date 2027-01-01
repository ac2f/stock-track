import { PartialType } from '@nestjs/swagger';
import { IsBoolean, IsDateString, IsEnum, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { MeasurementType } from '../../../common/enums/measurement-type.enum';

export class CreateRecurringJobDto {
  @IsUUID()
  customerId: string;

  @IsString()
  @MinLength(1)
  @MaxLength(160)
  title: string;

  @IsOptional()
  @IsUUID()
  serviceTypeId?: string | null;

  @IsOptional()
  @IsEnum(MeasurementType)
  billingUnit?: MeasurementType;

  @IsOptional()
  @IsNumber()
  @Min(0.001)
  quantity?: number;

  @IsNumber()
  @Min(0)
  unitPrice: number;

  @IsIn(['week', 'month'])
  period: 'week' | 'month';

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  every?: number;

  /** İlk işin düşeceği gün (YYYY-MM-DD). */
  @IsDateString()
  nextRunOn: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;
}

export class UpdateRecurringJobDto extends PartialType(CreateRecurringJobDto) {}

export class RunRecurringJobDto {
  /** Ekranda görünen sıradaki gün (YYYY-MM-DD): o dönemin işi bu arada açıldıysa bir sonraki dönem erkenden açılmaz. */
  @IsOptional()
  @IsDateString()
  nextRunOn?: string;
}
