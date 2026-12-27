import { IsDateString, IsOptional, IsString } from 'class-validator';
import { IsPromisedDay } from '../../../common/validators/is-promised-day.decorator';

/**
 * Tamamlanmış/var olan bir işleme kaydının düzenlenebilir alanları: işlenme ve
 * tamamlanma tarihleri, söz verilen gün ve not. (Tutar/faturalama değişmez — cari tutarlılığı için.)
 */
export class UpdateProcessingJobDto {
  @IsOptional()
  @IsDateString()
  processedAt?: string;

  @IsOptional()
  @IsDateString()
  completedAt?: string;

  /** Söz verilen teslim günü (YYYY-MM-DD); null günü kaldırır. */
  @IsPromisedDay()
  promisedDate?: string | null;

  @IsOptional()
  @IsString()
  note?: string;
}
