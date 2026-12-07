import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { NOTICE_CHANNELS } from './customer-notice.types';

export class MatrixItemDto {
  @IsString() @MaxLength(40) type: string;
  @IsIn(NOTICE_CHANNELS as unknown as string[]) channel: string;
  @IsBoolean() enabled: boolean;
  /** Boş/yok: varsayılan şablon. Uzunluk ve değişkenler hizmette doğrulanır. */
  @IsOptional() @IsString() @MaxLength(1100) template?: string | null;
  @IsOptional() @IsString() @MaxLength(260) subject?: string | null;
  @IsOptional() @IsString() @MaxLength(80) waTemplateName?: string | null;
  @IsOptional() @IsString() @MaxLength(12) waTemplateLang?: string | null;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @MaxLength(20, { each: true }) waTemplateParams?: string[] | null;
}

export class SaveMatrixDto {
  @IsArray() @ArrayMaxSize(60) @ValidateNested({ each: true }) @Type(() => MatrixItemDto) items: MatrixItemDto[];
}

export class SaveWhatsappDto {
  @IsString() @MaxLength(40) phoneNumberId: string;
  @IsString() @MaxLength(800) token: string;
}

export class TestNoticeDto {
  @IsString() @MaxLength(40) type: string;
  @IsIn(NOTICE_CHANNELS as unknown as string[]) channel: string;
  /** WhatsApp örneğinin gideceği numara (e-posta örneği yöneticinin kendi adresine gider). */
  @IsOptional() @IsString() @MaxLength(30) to?: string;
}
