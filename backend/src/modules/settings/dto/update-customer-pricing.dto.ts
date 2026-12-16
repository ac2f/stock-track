import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsNumber, IsObject, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';

export class LoyaltyTierDto {
  @IsString()
  @MaxLength(40)
  name: string;

  @IsNumber()
  @Min(0)
  minTurnover: number;

  @IsNumber()
  @Min(0)
  @Max(60)
  discountPercent: number;
}

/** Müşteri grupları liste indirimleri (%) ve sadakat kademeleri. */
export class UpdateCustomerPricingDto {
  @IsOptional()
  @IsObject()
  segmentDiscounts?: Record<string, number>;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => LoyaltyTierDto)
  loyaltyTiers?: LoyaltyTierDto[];
}
