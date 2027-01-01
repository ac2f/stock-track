import { IsCurrency } from '../../../common/validators/is-currency.decorator';
import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { COMPARISON_PERIODS, ComparisonPeriod } from '../comparison-period';

export class ReportQueryDto {
  /** Tutarların birimi; verilmezse işletmenin ana para birimi. */
  @IsOptional()
  @IsCurrency()
  currency?: string;

  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  @IsOptional()
  @IsUUID()
  warehouseId?: string;
}

export class ComparisonQueryDto {
  /** Tutarların birimi; verilmezse işletmenin ana para birimi. */
  @IsOptional()
  @IsCurrency()
  currency?: string;

  @IsOptional()
  @IsIn(COMPARISON_PERIODS)
  period?: ComparisonPeriod;

  /** Gösterilecek hafta/ay/yılın herhangi bir günü (varsayılan bugün). */
  @IsOptional()
  @IsDateString()
  date?: string;

  /** Yalnız `period=custom`: ikisi de dahil. */
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;
}

export class AgingQueryDto {
  /** Tutarların birimi; verilmezse işletmenin ana para birimi. */
  @IsOptional()
  @IsCurrency()
  currency?: string;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  // Yaşlandırmanın referans tarihi (varsayılan: bugün).
  @IsOptional()
  @IsDateString()
  asOf?: string;
}

export class TopListQueryDto {
  /** Tutarların birimi; verilmezse işletmenin ana para birimi. */
  @IsOptional()
  @IsCurrency()
  currency?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 10;
}
