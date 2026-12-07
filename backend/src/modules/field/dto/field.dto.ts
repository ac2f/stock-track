import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { APPOINTMENT_KINDS, APPOINTMENT_STATUSES } from '../entities/field-appointment.entity';
import type { AppointmentKind, AppointmentStatus } from '../entities/field-appointment.entity';

// Ham değerden okunur: örtük dönüşüm 'false' metnini true yapardı.
const toBool = ({ obj, key }: { obj: Record<string, unknown>; key: string }) => {
  const v = obj[key];
  return v === true || v === 'true' || v === '1' || v === 'on';
};

/** Çok parçalı (multipart) yükleme alanları: metin olarak gelir. */
export class UploadAttachmentDto {
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  customerVisible?: boolean;
}

export class UploadProofDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class SetAttachmentVisibilityDto {
  @IsBoolean()
  customerVisible: boolean;
}

export class StageItemDto {
  @IsOptional()
  @IsUUID()
  id?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(40)
  name: string;
}

export class ReplaceStagesDto {
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => StageItemDto)
  stages: StageItemDto[];
}

export class SetJobStageDto {
  @IsUUID()
  stageId: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class AdvanceJobStageDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class CreateAppointmentDto {
  @IsOptional()
  @IsUUID()
  jobId?: string;

  @IsOptional()
  @IsUUID()
  quoteId?: string;

  @IsEnum(APPOINTMENT_KINDS)
  kind: AppointmentKind;

  @IsString()
  @MinLength(1)
  @MaxLength(160)
  title: string;

  @IsISO8601()
  startsAt: string;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(720)
  durationMinutes?: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID('all', { each: true })
  assigneeIds?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class UpdateAppointmentDto {
  @IsOptional()
  @IsUUID()
  jobId?: string | null;

  @IsOptional()
  @IsUUID()
  quoteId?: string | null;

  @IsOptional()
  @IsEnum(APPOINTMENT_KINDS)
  kind?: AppointmentKind;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  title?: string;

  @IsOptional()
  @IsISO8601()
  startsAt?: string;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(720)
  durationMinutes?: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID('all', { each: true })
  assigneeIds?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @IsOptional()
  @IsEnum(APPOINTMENT_STATUSES)
  status?: AppointmentStatus;
}

export class QueryAppointmentsDto {
  @IsOptional()
  @IsISO8601()
  from?: string;

  @IsOptional()
  @IsISO8601()
  to?: string;

  @IsOptional()
  @IsUUID()
  assigneeId?: string;

  @IsOptional()
  @IsUUID()
  jobId?: string;

  @IsOptional()
  @IsUUID()
  quoteId?: string;

  @IsOptional()
  @IsEnum(APPOINTMENT_STATUSES)
  status?: AppointmentStatus;
}

export class QueryMineDto {
  @IsOptional()
  @IsISO8601()
  from?: string;

  @IsOptional()
  @IsISO8601()
  to?: string;
}

/** Müşteri yanıtı (panel ve portal ortak). */
export class ProofResponseDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}
