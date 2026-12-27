import { IsDateString, IsOptional, IsString, Matches } from 'class-validator';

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
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Söz verilen gün YYYY-AA-GG biçiminde olmalı.' })
  @IsDateString({ strict: true }, { message: 'Söz verilen gün geçerli bir tarih olmalı.' })
  promisedDate?: string | null;

  @IsOptional()
  @IsString()
  note?: string;
}
