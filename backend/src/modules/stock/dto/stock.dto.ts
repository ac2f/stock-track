import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { MOVEMENT_TYPES, MovementType } from '../entities/stock-movement.entity';

export class QueryMovementsDto {
  @IsOptional() @IsUUID() plateId?: string;
  @IsOptional() @IsUUID() warehouseId?: string;
  @IsOptional() @IsIn([...MOVEMENT_TYPES]) type?: MovementType;
  @IsOptional() @IsString() @MaxLength(30) refType?: string;
  @IsOptional() @IsUUID() refId?: string;
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit = 50;
}

export class CreateStockCountDto {
  @IsOptional() @IsString() @MaxLength(120) title?: string;
  @IsOptional() @IsUUID() warehouseId?: string;
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class CountLineInputDto {
  @IsUUID() lineId: string;

  /** Sayılan miktar; null → sayım girişi silinir (satır onayda atlanır). */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1_000_000_000) countedQty?: number | null;

  @IsOptional() @IsString() @MaxLength(200) note?: string;
}

export class ApproveCountDto {
  /** Ekranda görülen sayımın izi (`revision`): sayılanlar bu arada değiştiyse onaylanmaz (409). */
  @IsOptional()
  @IsString()
  seen?: string;
}

export class SaveCountLinesDto {
  @IsArray() @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => CountLineInputDto)
  lines: CountLineInputDto[];
}

/** Listede olmayan bir kalemi sayıma ekler (beklenen 0). */
export class AddCountLineDto {
  @IsUUID() plateId: string;
  @IsOptional() @IsUUID() warehouseId?: string;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1_000_000_000) countedQty: number;
}
