import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { LEGAL_KINDS, type LegalKind } from './entities/legal-document.entity';

export class AcceptLegalDto {
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID('all', { each: true })
  documentIds: string[];
}

export class ConsentDto {
  @IsBoolean()
  granted: boolean;
}

export class CreateLegalDocDto {
  @IsIn(LEGAL_KINDS as unknown as string[])
  kind: LegalKind;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title: string;

  @IsString()
  @MinLength(20)
  @MaxLength(60000)
  body: string;

  @IsOptional()
  @IsBoolean()
  required?: boolean;
}

export class UpdateLegalDocDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MinLength(20)
  @MaxLength(60000)
  body?: string;

  @IsOptional()
  @IsBoolean()
  required?: boolean;
}
