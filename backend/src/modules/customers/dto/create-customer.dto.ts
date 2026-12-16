import { CUSTOMER_SEGMENTS } from '../customer-pricing.util';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
} from 'class-validator';

export class CreateCustomerDto {
  @IsString()
  @MinLength(2)
  name: string;

  @IsOptional()
  @IsString()
  companyName?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  taxNumber?: string;

  // Açılış borcu; verilirse ledger'a OPENING hareketi olarak işlenir.
  @IsOptional()
  @IsNumber()
  openingBalance?: number;

  // Telegram bildirimleri için chat id (opsiyonel).
  @IsOptional()
  @IsString()
  telegramChatId?: string;

  // Varsayılan ödeme koşulu (gün); null = işletme varsayılanı.
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(720)
  paymentTermDays?: number | null;

  // Kredi limiti (baz para); null = sınırsız.
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  creditLimit?: number | null;

  // Müşteri bildirimi tercihi (iş durumu e-postası / WhatsApp); false = bu kanaldan gönderme.
  @IsOptional()
  @IsBoolean()
  notifyEmail?: boolean;

  @IsOptional()
  @IsBoolean()
  notifyWhatsapp?: boolean;

  // Müşteri grubu (fiyat listesi) ve özel liste indirimi (%).
  @IsOptional()
  @IsIn([...CUSTOMER_SEGMENTS, null])
  segment?: string | null;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(60)
  discountPercent?: number | null;
}
