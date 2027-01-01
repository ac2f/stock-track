import { Type } from 'class-transformer';
import { IsCurrency } from '../../../common/validators/is-currency.decorator';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNumber,
  IsObject,
  IsPositive,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaymentMethod } from '../../../common/enums/payment-method.enum';
import { PaymentDirection } from '../../../common/enums/payment-direction.enum';

/** Paranın bir birimdeki borca ayrılan parçası. */
export class PaymentAllocationDto {
  @IsCurrency()
  currency: string;

  /** Bu borca ayrılan para (tahsilatın biriminde, KDV hariç). */
  @IsNumber()
  @Min(0.01)
  paid: number;

  /** 1 borç birimi = kaç tahsilat birimi; verilmezse o günün kuru. */
  @IsOptional()
  @IsNumber()
  @IsPositive({ message: 'Kur sıfırdan büyük olmalı.' })
  rate?: number;
}

/**
 * Ödeme alma/verme. method'a göre koşullu zorunluluklar servis katmanında doğrulanır:
 *  - cash          → receivedById zorunlu.
 *  - bank_transfer → bankAccountId zorunlu.
 * direction verilmezse INCOMING (tahsilat) varsayılır.
 */
export class CreatePaymentDto {
  @IsNumber()
  @Min(0.01)
  amount: number;

  // KDV'li tahsilat: tutar bu oranda KDV içerir; cariden KDV hariç kısmı düşer (0 → KDV'siz).
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  vatRate?: number;

  @IsEnum(PaymentMethod)
  method: PaymentMethod;

  @IsOptional()
  @IsEnum(PaymentDirection)
  direction?: PaymentDirection;

  @IsOptional()
  @IsString()
  @IsCurrency()
  currency?: string;

  @IsOptional()
  @IsDateString()
  paymentDate?: string;

  @IsOptional()
  @IsUUID()
  receivedById?: string;

  @IsOptional()
  @IsUUID()
  bankAccountId?: string;

  // Kart ile ödemede işletme/POS adı (serbest metin).
  @IsOptional()
  @IsString()
  cardBusinessName?: string;

  @IsOptional()
  @IsString()
  referenceNo?: string;

  @IsOptional()
  @IsString()
  note?: string;

  // "Borç kapa": tahsilattan sonra kalan borç varsa, kalan fark İNDİRİM olarak
  // yazılıp cari borcu sıfırlanır (yön=incoming iken anlamlıdır).
  @IsOptional()
  @IsBoolean()
  closeDebt?: boolean;

  /** Borcu kapatanın ekranda gördüğü bakiye: bu arada değiştiyse görmediği borç silinmez. */
  @IsOptional()
  @IsNumber()
  expectedBalance?: number;

  /**
   * Paranın borçlara dağılımı (ekranda görülüp değiştirilebilen). Verilmezse önce aynı birimdeki borç, artanla öbür
   * birimlerdeki borçlar kapanır. Toplamı, cariye işlenen tutara eşit olmalı.
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => PaymentAllocationDto)
  allocations?: PaymentAllocationDto[];

  /** Borç kapatanın gördüğü, hesap birimi dışındaki bakiyeler ({"USD": 1000}). */
  @IsOptional()
  @IsObject()
  expectedOther?: Record<string, number>;

  /** İşlem internet yokken yapılıp sonradan gönderildi: para alınmıştır, reddedilmez; yalnız onaylanan fark yazılır. */
  @IsOptional()
  @IsBoolean()
  collectedOffline?: boolean;
}
