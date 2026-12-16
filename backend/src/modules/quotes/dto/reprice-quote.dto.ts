import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsNumber, IsUUID, Min, ValidateNested } from 'class-validator';

export class RepriceLineDto {
  @IsUUID()
  itemId: string;

  @IsNumber({ maxDecimalPlaces: 4 })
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
}
