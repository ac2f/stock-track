import { IsEnum, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { QuoteStatus } from '../../../common/enums/quote-status.enum';

export const LOST_REASONS = ['price', 'time', 'competitor', 'no_need', 'no_answer', 'other'] as const;
export type LostReason = (typeof LOST_REASONS)[number];

export class UpdateQuoteStatusDto {
  @IsEnum(QuoteStatus)
  status: QuoteStatus;

  /** Reddedilirken (kaybedilen teklif) neden — dönüşüm raporunda görünür. */
  @IsOptional()
  @IsIn(LOST_REASONS as unknown as string[])
  lostReason?: LostReason;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  lostNote?: string;
}
