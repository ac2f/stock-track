import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { CHEQUE_KINDS, CHEQUE_STATUSES, ChequeKind, ChequeStatus } from '../entities/cheque.entity';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class CreateChequeDto {
  @IsUUID()
  customerId: string;

  @IsIn(CHEQUE_KINDS as unknown as string[])
  kind: ChequeKind;

  @IsString()
  @Length(1, 60)
  serialNo: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  bankName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  drawer?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(999999999999)
  amount: number;

  /** Alındığı gün (YYYY-AA-GG); boşsa bugün. */
  @IsOptional()
  @IsDateString()
  receivedDate?: string;

  @IsDateString()
  dueDate: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class UpdateChequeStatusDto {
  @IsIn(CHEQUE_STATUSES as unknown as string[])
  status: ChequeStatus;

  @IsOptional()
  @IsDateString()
  date?: string;

  /** Ciro edilen (status = endorsed için zorunlu). */
  @IsOptional()
  @IsString()
  @MaxLength(160)
  endorsedTo?: string;

  /** Tahsil edilen banka hesabı (status = collected, ops.). */
  @IsOptional()
  @IsUUID()
  bankAccountId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class QueryChequeDto extends PaginationDto {
  @IsOptional()
  @IsIn(CHEQUE_STATUSES as unknown as string[])
  status?: ChequeStatus;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  /** Vadesi bu günden (dahil) sonra. */
  @IsOptional()
  @IsDateString()
  dueFrom?: string;

  @IsOptional()
  @IsDateString()
  dueTo?: string;

  /** true: yalnız vadesi geçmiş portföy evrakı. */
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  overdue?: boolean;
}
