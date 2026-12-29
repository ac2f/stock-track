import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsPositive, IsString, Max, MaxLength, Min } from 'class-validator';

export const HISTORY_KINDS = ['in', 'cut', 'sold'] as const;
export type HistoryFilter = (typeof HISTORY_KINDS)[number];

export class QueryStockHistoryDto {
  /** Boşsa hepsi (düzeltme, sayım ve devirler dahil). */
  @IsOptional() @IsIn([...HISTORY_KINDS]) kind?: HistoryFilter;
  @IsOptional() @IsString() @MaxLength(120) search?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 50;
}

export class RemoveEntryDto {
  /** Ekranda görülen, stoktan çıkacak miktar; arada değiştiyse hiçbir şey silinmez (409). */
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  expected: number;
}
