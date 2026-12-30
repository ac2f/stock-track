import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsNumber, IsOptional, IsUUID, Min, ValidateNested } from 'class-validator';

export class RepriceLineDto {
  @IsUUID()
  itemId: string;

  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0)
  unitPrice: number;
}

/** Onaylı teklifte yalnız birim fiyatlar düzeltilir (miktar/ebat/malzeme değişmez). */
export class RepriceQuoteDto {
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => RepriceLineDto)
  items: RepriceLineDto[];

  /** Toplam fiyatlı teklifte: yeni toplam (kalem fiyatı verilmez, paylar aynı oranda değişir). */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  totalPrice?: number;
}
