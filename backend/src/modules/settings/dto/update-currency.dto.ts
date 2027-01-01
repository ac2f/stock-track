import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsIn, IsNumber, IsOptional, Max, Min, ValidateIf, ValidateNested } from 'class-validator';
import { CURRENCIES, LEDGER_CURRENCY } from '../../../common/money/currency';
import { IsCurrency } from '../../../common/validators/is-currency.decorator';

export class ShopRateDto {
  @IsIn(CURRENCIES.filter((c) => c !== LEDGER_CURRENCY))
  currency: string;

  /** 1 birim = kaç TRY; `null`: otomatik kura dön. */
  @ValidateIf((o: ShopRateDto) => o.rate !== null)
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0.000001)
  @Max(1_000_000)
  rate: number | null;
}

export class DayRatesDto {
  @IsDateString()
  date: string;
}

/** Döviz tercihleri. Kayıtlar çevrilmez; yalnız görüntüleme ve yeni kayıtta önce gelen birim değişir. */
export class UpdateCurrencyDto {
  @IsOptional()
  @IsCurrency()
  main?: string;

  /** Formlarda seçilebilen birimler (ana birim ve TRY hep vardır). */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(CURRENCIES.length)
  @IsIn(CURRENCIES, { each: true })
  currencies?: string[];

  /** Müşteri belgelerinde tutarın karşılığı (≈) yazılsın mı. */
  @IsOptional()
  @IsBoolean()
  showEquivalent?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(CURRENCIES.length)
  @ValidateNested({ each: true })
  @Type(() => ShopRateDto)
  rates?: ShopRateDto[];
}
