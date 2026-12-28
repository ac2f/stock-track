import { Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { ChangeRequestStatus } from '../change-request.entity';
import { CHANGE_REQUEST_TYPE_KEYS } from '../change-request.types';

const STATUSES = Object.values(ChangeRequestStatus);

/** Talep listesi süzgeci. */
export class QueryChangeRequestsDto {
  @IsOptional()
  @IsIn(STATUSES)
  status?: ChangeRequestStatus;

  @IsOptional()
  @IsIn(CHANGE_REQUEST_TYPE_KEYS)
  type?: string;

  /** Yalnız sistem sahibinin listesinde: işletme süzgeci. */
  @IsOptional()
  @IsUUID()
  shopId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class ApproveChangeRequestDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;

  /** Talep açıldıktan sonra mevcut veri değiştiyse yine de uygula. */
  @IsOptional()
  @IsBoolean()
  force?: boolean;

  /** Ekranda görülen talebin `updatedAt` değeri: işletme bu arada talebi değiştirdiyse onaylanmaz (409). */
  @IsOptional()
  @IsDateString()
  seenUpdatedAt?: string;
}

export class RejectChangeRequestDto {
  /** Ret nedeni zorunlu: işletme neden reddedildiğini görür. */
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  note: string;
}
