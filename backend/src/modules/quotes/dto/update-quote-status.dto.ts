import { IsEnum, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { QuoteStatus } from '../../../common/enums/quote-status.enum';

export const LOST_REASONS = ['price', 'time', 'competitor', 'no_need', 'no_answer', 'other'] as const;
export type LostReason = (typeof LOST_REASONS)[number];

export class UpdateQuoteStatusDto {
  @IsEnum(QuoteStatus)
  status: QuoteStatus;

  /**
   * Ekranda görülen teklifin bir kaleminin kimliği. Teklif düzenlenince kalemler yeniden yazılır: kimlik artık teklifte
   * yoksa teklif bu arada değişmiştir ve işlem yapılmaz (409).
   */
  @IsOptional()
  @IsUUID()
  seenItemId?: string;

  /** Reddedilirken (kaybedilen teklif) neden — dönüşüm raporunda görünür. */
  @IsOptional()
  @IsIn(LOST_REASONS as unknown as string[])
  lostReason?: LostReason;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  lostNote?: string;
}
