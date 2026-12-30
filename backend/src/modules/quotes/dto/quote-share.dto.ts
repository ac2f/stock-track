import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

/** Müşterinin bağlantıdan yanıtı (onay/ret/revizyon) — isteğe bağlı not ve ad. */
export class PublicQuoteDecisionDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  /** Müşterinin baktığı hâlin izi (`revision`); teklif o sırada değiştiyse yanıt 409 alır. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  seen?: string;
}

/** Değişiklik isteğini reddederken müşteriye yazılan kısa neden. */
export class RejectRevisionDto {
  @IsString()
  @Matches(/\S/, { message: 'İsteğin neden reddedildiğini yazın.' })
  @MaxLength(500)
  note: string;
}

export class SaveQuoteTemplateDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;

  @IsArray()
  @ArrayMaxSize(200)
  @Type(() => Object)
  items: Record<string, unknown>[];
}

export class QuoteStatsQueryDto {
  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;
}
