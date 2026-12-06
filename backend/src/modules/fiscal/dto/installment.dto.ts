import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaymentMethod } from '../../../common/enums/payment-method.enum';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class CreateInstallmentPlanDto {
  @IsUUID()
  customerId: string;

  @IsOptional()
  @IsUUID()
  saleId?: string;

  /** Taksitlendirilecek toplam tutar (baz para). */
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(999999999999)
  totalAmount: number;

  @IsInt()
  @Min(2)
  @Max(60)
  count: number;

  /** İlk taksit vadesi (YYYY-AA-GG). */
  @IsDateString()
  firstDueDate: string;

  /** Taksitler arası ay (varsayılan 1). */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  intervalMonths?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

/** Taksit tahsilatı: gerçek bir müşteri tahsilatı (Payment) kaydedilir ve taksite bağlanır. */
export class PayInstallmentDto {
  /** Verilmezse taksitin kalan tutarı. Kalandan fazlası reddedilir. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount?: number;

  @IsEnum(PaymentMethod)
  method: PaymentMethod;

  @IsOptional()
  @IsDateString()
  paymentDate?: string;

  @IsOptional()
  @IsUUID()
  receivedById?: string;

  @IsOptional()
  @IsUUID()
  bankAccountId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class QueryInstallmentPlanDto extends PaginationDto {
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsIn(['active', 'completed', 'cancelled'])
  status?: 'active' | 'completed' | 'cancelled';
}

export class QueryDueInstallmentsDto {
  /** Bu gün (dahil) ve öncesi vadeli ödenmemiş taksitler; boşsa bugün. */
  @IsOptional()
  @IsDateString()
  until?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}
