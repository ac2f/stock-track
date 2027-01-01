import { Type } from 'class-transformer';
import { PaymentAllocationDto } from './create-payment.dto';
import { IsCurrency } from '../../../common/validators/is-currency.decorator';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaymentMethod } from '../../../common/enums/payment-method.enum';

/**
 * Geçmiş bir ödemenin düzenlenmesi (yalnızca son 3 gün içinde kaydedilenler).
 * Verilmeyen alanlar korunur. Yöntem değişirse yöntem-özel alan da güncellenir.
 * receivedById/bankAccountId/cardBusinessName için boş string ("") gönderilirse
 * ilgili alan temizlenir.
 */
export class UpdatePaymentDto {
  @IsOptional()
  @IsNumber()
  @Min(0.01)
  amount?: number;

  // KDV'li tahsilat: tutar bu oranda KDV içerir; cariden KDV hariç kısmı düşer (0 → KDV'siz yapar).
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  vatRate?: number;

  @IsOptional()
  @IsEnum(PaymentMethod)
  method?: PaymentMethod;

  @IsOptional()
  @IsString()
  @IsCurrency()
  currency?: string;

  /** Paranın borçlara yeni dağılımı; verilmezse kayıttaki kurlarla yeniden dağıtılır. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => PaymentAllocationDto)
  allocations?: PaymentAllocationDto[];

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
  cardBusinessName?: string | null;

  @IsOptional()
  @IsString()
  note?: string | null;
}
