import { IsCurrency } from '../../../common/validators/is-currency.decorator';
import { IsDateString, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

export class CreateSupplierPaymentDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(999_999_999)
  amount: number;

  /** Borcun para birimi; verilmezse TRY. */
  @IsOptional()
  @IsCurrency()
  currency?: string;

  /** Ödeme günü (YYYY-AA-GG); verilmezse bugün. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Ödeme tarihi YYYY-AA-GG biçiminde olmalı.' })
  @IsDateString({ strict: true }, { message: 'Ödeme tarihi geçerli bir gün olmalı.' })
  paidOn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}
