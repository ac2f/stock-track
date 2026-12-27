import { Transform, Type } from 'class-transformer';
import {
  Equals,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { INTRO_MAX_LEN, REVIEW_MAX_LEN, REVIEW_MIN_LEN } from '../showcase.util';
import { REVIEW_REPORT_REASONS, type ReviewReportReason } from '../entities/shop-review-report.entity';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Boş metin → null (alan temizlenir). */
const blankToNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value);

export class UpdateShowcaseProfileDto {
  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  slug?: string;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(INTRO_MAX_LEN)
  intro?: string | null;

  /** 7 günlük çalışma saati dizisi (Pazartesi'den) ya da null (temizle); ayrıntılı doğrulama hizmette. */
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsArray()
  hours?: unknown[] | null;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(40)
  whatsapp?: string | null;

  @IsOptional()
  @IsObject()
  contactShow?: { phone?: boolean; whatsapp?: boolean; website?: boolean };

  @IsOptional()
  @IsBoolean()
  reviewsEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  canReview?: boolean;

  @IsOptional()
  @IsBoolean()
  quoteRequestsEnabled?: boolean;
}

/** Vitrinden üye olmadan gönderilen teklif isteği. */
export class ShowcaseQuoteRequestDto {
  @IsUUID()
  serviceTypeId: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1_000_000)
  measure?: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0.001, { message: 'Miktar sıfırdan büyük olmalı.' })
  @Max(100_000)
  quantity: number;

  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Adınızı yazın.' })
  @MaxLength(120)
  name: string;

  /** Alan koduyla birlikte (en az 10 rakam): işletme bu numaradan döner. */
  @Transform(trim)
  @IsString()
  @MaxLength(40)
  @Matches(/^[\d\s()+./-]+$/, { message: 'Telefon numaranızı alan koduyla yazın.' })
  @Matches(/(\d\D*){10}/, { message: 'Telefon numaranızı alan koduyla yazın.' })
  phone: string;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(1000)
  note?: string | null;

  /** Bilgilerinin işletmeye iletileceğini okudu. Ham değere bakılır: örtük dönüşüm "false" yazısını true yapar. */
  @Transform(({ obj }) => (obj as { accepted?: unknown }).accepted)
  @Equals(true, { message: 'Bilgilendirme metnini okuduğunuzu işaretleyin.' })
  accepted: boolean;
}

export class ReviewDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating: number;

  @Transform(trim)
  @IsString()
  @MinLength(REVIEW_MIN_LEN)
  @MaxLength(REVIEW_MAX_LEN)
  body: string;
}

export class ReplyDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  text: string;
}

export class ReportReviewDto {
  @IsIn(REVIEW_REPORT_REASONS as unknown as string[])
  reason: ReviewReportReason;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(300)
  note?: string | null;
}

export class FeaturedDto {
  @IsIn(['profile', 'card'])
  kind: 'profile' | 'card';

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(80)
  title?: string | null;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(300)
  body?: string | null;

  /** Bitiş anı (ISO 8601) ya da null (süresiz). */
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsDateString()
  endsAt?: string | null;
}

export class ModerationNoteDto {
  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(300)
  note?: string | null;
}

export class PageDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit = 10;

  get skip(): number {
    return (this.page - 1) * this.limit;
  }
}

export const PUBLIC_SORTS = ['featured', 'rating', 'reviews', 'name', 'new'] as const;
export type PublicSort = (typeof PUBLIC_SORTS)[number];

/** Herkese açık işletme listesi sorgusu (il/ilçe/iş kolu/arama/sıralama). */
export class QueryPublicShopsDto extends PaginationDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  il?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  ilce?: string;

  /** İş kolu: etiket kimliği ya da adı. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  label?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @IsIn(PUBLIC_SORTS as unknown as string[])
  sort?: PublicSort;
}

export class QueryAdminReviewsDto extends PageDto {
  /** reported: açık şikâyeti olanlar · hidden: gizlenenler · all: hepsi. */
  @IsOptional()
  @IsIn(['reported', 'hidden', 'all'])
  status?: 'reported' | 'hidden' | 'all';
}
