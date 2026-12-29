import {
  IsBoolean, IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaymentMethod } from '../../../common/enums/payment-method.enum';

/** Cariye doğrudan indirim (küsurat silme dahil) — CREDIT olarak işlenir; borcu aşamaz. */
export class ApplyDiscountDto {
  @IsNumber()
  @Min(0.01)
  amount: number;

  /** İndirimi yapanın ekranda gördüğü bakiye: bu arada değiştiyse yazılmaz. */
  @IsOptional()
  @IsNumber()
  expectedBalance?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;

  @IsOptional()
  @IsDateString()
  occurredAt?: string;
}

/**
 * Borcu kapatma: tahsil edilen tutar (varsa) gerçek bir ödeme olarak, kalan fark
 * İNDİRİM olarak işlenir; borç sıfırlanır.
 *  - paidAmount = 0 → hiç para alınmadan borç kapatma (tamamı indirim).
 *  - paidAmount > 0 → yöntem (nakit/havale/kart) ve yönteme göre teslim alan
 *    çalışan / banka hesabı / POS adı zorunlu olur (ödeme formundaki gibi).
 */
export class SettleDebtDto {
  @IsNumber()
  @Min(0)
  paidAmount: number;

  /** Borcu kapatanın ekranda gördüğü bakiye: bu arada değiştiyse görmediği borç silinmez. */
  @IsOptional()
  @IsNumber()
  expectedBalance?: number;

  /** İşlem internet yokken yapılıp sonradan gönderildi: para alınmıştır, reddedilmez; yalnız onaylanan fark yazılır. */
  @IsOptional()
  @IsBoolean()
  collectedOffline?: boolean;

  // KDV'li tahsilat: tutar bu oranda KDV içerir; cariden KDV hariç kısmı düşer (0 → KDV'siz).
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  vatRate?: number;

  @IsOptional()
  @IsEnum(PaymentMethod)
  method?: PaymentMethod;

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
  cardBusinessName?: string;

  @IsOptional()
  @IsString()
  note?: string;
}
